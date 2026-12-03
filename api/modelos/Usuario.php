<?php
// MODELO de usuarios: solo consultas a la base. Lo usan auth.php, cuenta.php y usuarios.php

class Usuario
{
    // todos los datos de un usuario MENOS password_hash, con su plan y el espacio que usa
    private const SQL_PANEL = 'SELECT u.id, u.nombre_usuario, u.correo, u.rol, u.activo, u.fecha_registro,
                                      u.plan_id, p.nombre AS plan_nombre, p.limite_gb, p.precio_mensual,
                                      (SELECT COALESCE(SUM(a.tamano), 0) FROM archivos a WHERE a.usuario_id = u.id) AS espacio_usado
                               FROM usuarios u
                               JOIN planes p ON p.id = u.plan_id';

    // lista del panel
    public static function listar(PDO $pdo): array
    {
        return $pdo->query(self::SQL_PANEL . ' ORDER BY u.id')->fetchAll();
    }

    // un usuario para el panel, o null
    public static function buscar(PDO $pdo, int $id): ?array
    {
        $stmt = $pdo->prepare(self::SQL_PANEL . ' WHERE u.id = :id');
        $stmt->execute(['id' => $id]);
        return $stmt->fetch() ?: null;
    }

    // mi cuenta, con el espacio usado de la VISTA vw_resumen_almacenamiento
    public static function datosCuenta(PDO $pdo, int $id): ?array
    {
        if (!objetosBd()) {
            return self::datosCuentaSinVista($pdo, $id);
        }
        $stmt = $pdo->prepare(
            'SELECT u.id, u.nombre_usuario, u.correo, u.rol, u.fecha_registro,
                    p.clave AS plan,
                    v.plan_nombre, v.limite_gb, v.total_elementos,
                    v.bytes_usados AS espacio_usado,
                    ROUND(v.mb_usados, 2) AS mb_usados,
                    ROUND(v.gb_usados, 4) AS gb_usados,
                    ROUND(v.porcentaje_uso, 2) AS porcentaje_uso
             FROM usuarios u
             JOIN planes p ON p.id = u.plan_id
             JOIN vw_resumen_almacenamiento v ON v.usuario_id = u.id
             WHERE u.id = :id'
        );
        $stmt->execute(['id' => $id]);
        return $stmt->fetch() ?: null;
    }

    // lo mismo que la vista, con JOIN y SUM aqui (para hostings que no permiten CREATE VIEW)
    private static function datosCuentaSinVista(PDO $pdo, int $id): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT u.id, u.nombre_usuario, u.correo, u.rol, u.fecha_registro,
                    p.clave AS plan, p.nombre AS plan_nombre, p.limite_gb,
                    COUNT(a.id) AS total_elementos,
                    IFNULL(SUM(a.tamano), 0) AS espacio_usado,
                    ROUND(IFNULL(SUM(a.tamano), 0) / 1048576, 2) AS mb_usados,
                    ROUND(IFNULL(SUM(a.tamano), 0) / 1073741824, 4) AS gb_usados,
                    ROUND(IFNULL(SUM(a.tamano), 0) / (p.limite_gb * 1073741824) * 100, 2) AS porcentaje_uso
             FROM usuarios u
             JOIN planes p ON p.id = u.plan_id
             LEFT JOIN archivos a ON a.usuario_id = u.id
             WHERE u.id = :id
             GROUP BY u.id, u.nombre_usuario, u.correo, u.rol, u.fecha_registro, p.clave, p.nombre, p.limite_gb'
        );
        $stmt->execute(['id' => $id]);
        return $stmt->fetch() ?: null;
    }

    // datos para iniciar sesion (con el hash), o null si el correo no existe
    public static function buscarParaLogin(PDO $pdo, string $correo): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT id, nombre_usuario, correo, password_hash, rol, plan_id, activo
             FROM usuarios WHERE correo = :correo LIMIT 1'
        );
        $stmt->execute(['correo' => $correo]);
        return $stmt->fetch() ?: null;
    }

    // hash guardado del usuario (para revisar la contraseña actual)
    public static function hashDe(PDO $pdo, int $id): ?string
    {
        $stmt = $pdo->prepare('SELECT password_hash FROM usuarios WHERE id = :id');
        $stmt->execute(['id' => $id]);
        return $stmt->fetchColumn() ?: null;
    }

    // true si otro usuario ya tiene ese correo
    public static function correoEnUso(PDO $pdo, string $correo, int $sinContarId = 0): bool
    {
        $stmt = $pdo->prepare('SELECT id FROM usuarios WHERE correo = :correo AND id <> :id LIMIT 1');
        $stmt->execute(['correo' => $correo, 'id' => $sinContarId]);
        return (bool) $stmt->fetch();
    }

    // crea un usuario desde el panel (el TRIGGER trg_validar_hash_usuario revisa el hash)
    public static function crear(PDO $pdo, array $datos): int
    {
        $pdo->prepare(
            'INSERT INTO usuarios (nombre_usuario, correo, password_hash, rol, plan_id)
             VALUES (:nombre_usuario, :correo, :password_hash, :rol, :plan_id)'
        )->execute($datos);
        return (int) $pdo->lastInsertId();
    }

    // cambia solo los campos que vienen (los nombres ya los valido el controlador)
    public static function actualizar(PDO $pdo, int $id, array $datos): void
    {
        $sets = [];
        foreach (array_keys($datos) as $campo) {
            $sets[] = "$campo = :$campo";
        }
        $datos['id'] = $id;
        $pdo->prepare('UPDATE usuarios SET ' . implode(', ', $sets) . ' WHERE id = :id')->execute($datos);
    }

    public static function contar(PDO $pdo): int
    {
        return (int) $pdo->query('SELECT COUNT(*) FROM usuarios')->fetchColumn();
    }

    public static function contarAdmins(PDO $pdo): int
    {
        return (int) $pdo->query("SELECT COUNT(*) FROM usuarios WHERE rol = 'admin'")->fetchColumn();
    }

    // TRANSACCION: borra sus archivos y al usuario, las dos cosas o ninguna
    public static function eliminarConArchivos(PDO $pdo, int $id): void
    {
        $pdo->beginTransaction();
        $pdo->prepare('DELETE FROM archivos WHERE usuario_id = :id')->execute(['id' => $id]);
        $pdo->prepare('DELETE FROM usuarios WHERE id = :id')->execute(['id' => $id]);
        $pdo->commit();
    }

    // TRANSACCION del registro: usuario + primer pago cifrado (AES_ENCRYPT) + bitacora.
    // Si algo falla, el controlador hace rollBack y no queda nada a medias. Regresa el id nuevo
    public static function registrarConPago(PDO $pdo, string $nombre, string $correo, string $hash,
                                            array $plan, string $metodoPago, string $datoFiscal, string $llaveAes): int
    {
        $pdo->beginTransaction();

        // 1. usuario (dispara trg_validar_hash_usuario)
        $pdo->prepare('INSERT INTO usuarios (nombre_usuario, correo, password_hash, plan_id) VALUES (?, ?, ?, ?)')
            ->execute([$nombre, $correo, $hash, $plan['id']]);
        $usuarioId = (int) $pdo->lastInsertId();

        // 2. pago con el dato sensible cifrado
        $pdo->prepare(
            'INSERT INTO pagos (usuario_id, plan_id, monto, metodo_pago, dato_fiscal_cifrado, estado)
             VALUES (?, ?, ?, ?, AES_ENCRYPT(?, ?), ?)'
        )->execute([$usuarioId, $plan['id'], $plan['precio_mensual'], $metodoPago, $datoFiscal, $llaveAes, 'completado']);
        $pagoId = (int) $pdo->lastInsertId();

        // 3. bitacora
        $pdo->prepare(
            'INSERT INTO bitacora_auditoria (tabla_afectada, accion, registro_id, usuario_id, descripcion)
             VALUES (?, ?, ?, ?, ?)'
        )->execute(['pagos', 'INSERT', $pagoId, $usuarioId,
                    "Registro inicial y pago del plan {$plan['nombre']} por \${$plan['precio_mensual']}"]);

        $pdo->commit();
        return $usuarioId;
    }
}
