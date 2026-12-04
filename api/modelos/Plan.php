<?php
// MODELO de planes: solo consultas a la base. No valida ni responde (eso lo hace api/planes.php)

class Plan
{
    // datos del plan y cuantos usuarios lo tienen
    private const SQL = 'SELECT p.id, p.nombre, p.limite_gb, p.precio_mensual, p.clave,
                                p.descripcion, p.caracteristicas, p.destacado, p.activo, p.orden,
                                (SELECT COUNT(*) FROM usuarios u WHERE u.plan_id = p.id) AS usuarios
                         FROM planes p';

    // todos los planes (o solo los visibles), en su orden
    public static function listar(PDO $pdo, bool $soloVisibles): array
    {
        return $pdo->query(self::SQL . ($soloVisibles ? ' WHERE p.activo = 1' : '') . ' ORDER BY p.orden')->fetchAll();
    }

    // un plan por id, o null si no existe
    public static function buscar(PDO $pdo, int $id): ?array
    {
        $stmt = $pdo->prepare(self::SQL . ' WHERE p.id = :id');
        $stmt->execute(['id' => $id]);
        return $stmt->fetch() ?: null;
    }

    // true si otro plan ya usa esa clave
    public static function claveEnUso(PDO $pdo, string $clave, int $sinContarId = 0): bool
    {
        $stmt = $pdo->prepare('SELECT id FROM planes WHERE clave = :clave AND id <> :id LIMIT 1');
        $stmt->execute(['clave' => $clave, 'id' => $sinContarId]);
        return (bool) $stmt->fetch();
    }

    // crea el plan y regresa su id
    public static function crear(PDO $pdo, array $datos): int
    {
        $stmt = $pdo->prepare(
            'INSERT INTO planes (clave, nombre, descripcion, caracteristicas, destacado, limite_gb, precio_mensual)
             VALUES (:clave, :nombre, :descripcion, :caracteristicas, :destacado, :limite_gb, :precio_mensual)'
        );
        $stmt->execute($datos);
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
        $pdo->prepare('UPDATE planes SET ' . implode(', ', $sets) . ' WHERE id = :id')->execute($datos);
    }

    // cuantos usuarios tienen este plan
    public static function contarUsuarios(PDO $pdo, int $id): int
    {
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM usuarios WHERE plan_id = :id');
        $stmt->execute(['id' => $id]);
        return (int) $stmt->fetchColumn();
    }

    // planes visibles para los <select> del panel
    public static function paraSelect(PDO $pdo): array
    {
        return $pdo->query('SELECT id, clave, nombre, limite_gb, precio_mensual FROM planes WHERE activo = 1 ORDER BY orden')->fetchAll();
    }

    // true si el plan existe y esta visible
    public static function existeVisible(PDO $pdo, int $id): bool
    {
        $stmt = $pdo->prepare('SELECT id FROM planes WHERE id = :id AND activo = 1');
        $stmt->execute(['id' => $id]);
        return (bool) $stmt->fetch();
    }

    // plan visible por su clave (registro), o null
    public static function visiblePorClave(PDO $pdo, string $clave): ?array
    {
        $stmt = $pdo->prepare('SELECT id, nombre, precio_mensual FROM planes WHERE clave = :clave AND activo = 1 LIMIT 1');
        $stmt->execute(['clave' => $clave]);
        return $stmt->fetch() ?: null;
    }

    public static function contarVisibles(PDO $pdo): int
    {
        return (int) $pdo->query('SELECT COUNT(*) FROM planes WHERE activo = 1')->fetchColumn();
    }

    public static function eliminar(PDO $pdo, int $id): void
    {
        $pdo->prepare('DELETE FROM planes WHERE id = :id')->execute(['id' => $id]);
    }
}
