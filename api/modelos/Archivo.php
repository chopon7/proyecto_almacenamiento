<?php
// MODELO de archivos y carpetas: solo consultas a la base (tablas, vista, procedimientos).
// No valida ni responde: eso lo hace api/archivos.php

class Archivo
{
    // columnas que la pagina necesita de cada archivo
    private const COLUMNAS = "id, carpeta_id, nombre, tipo, mime, tamano, destacado, compartido, en_papelera,
                              'Tú' AS propietario, DATE(creado) AS fecha";

    // sin triggers (hosting que no los permite): escribe en la bitacora lo mismo que escribirian ellos
    private static function registrar(PDO $pdo, string $accion, int $id, int $usuarioId, string $texto): void
    {
        if (objetosBd()) {
            return; // con triggers, la base ya lo registra sola
        }
        $pdo->prepare(
            "INSERT INTO bitacora_auditoria (tabla_afectada, accion, registro_id, usuario_id, descripcion)
             VALUES ('archivos', :accion, :id, :usuario, :texto)"
        )->execute(['accion' => $accion, 'id' => $id, 'usuario' => $usuarioId, 'texto' => $texto]);
    }

    // nombre y estado de papelera antes de un cambio (para la bitacora sin triggers)
    private static function antes(PDO $pdo, int $id, int $usuarioId): ?array
    {
        if (objetosBd()) {
            return null;
        }
        $stmt = $pdo->prepare('SELECT nombre, en_papelera FROM archivos WHERE id = :id AND usuario_id = :usuario');
        $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);
        return $stmt->fetch() ?: null;
    }

    // mis archivos (con busqueda por nombre); las carpetas primero
    public static function listar(PDO $pdo, int $usuarioId, string $buscar = ''): array
    {
        $stmt = $pdo->prepare(
            'SELECT ' . self::COLUMNAS . " FROM archivos
             WHERE usuario_id = :usuario AND nombre LIKE :buscar
             ORDER BY tipo = 'carpeta' DESC, id ASC"
        );
        $stmt->execute(['usuario' => $usuarioId, 'buscar' => "%$buscar%"]);
        return $stmt->fetchAll();
    }

    // un archivo mio por id, o null
    public static function buscar(PDO $pdo, int $id, int $usuarioId): ?array
    {
        $stmt = $pdo->prepare('SELECT ' . self::COLUMNAS . ' FROM archivos WHERE id = :id AND usuario_id = :usuario');
        $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);
        return $stmt->fetch() ?: null;
    }

    // VISTA vw_archivos_compartidos_detalle: lo que otros me compartieron
    public static function compartidosConmigo(PDO $pdo, int $usuarioId): array
    {
        // sin la vista: los mismos JOIN que la vista, aqui mismo
        $origen = objetosBd() ? 'vw_archivos_compartidos_detalle' :
            '(SELECT ac.archivo_id, a.nombre AS archivo_nombre, a.tipo AS archivo_tipo, a.mime, a.tamano,
                     ac.permiso, ac.fecha_compartido, prop.nombre_usuario AS propietario_nombre,
                     ac.usuario_destino_id
              FROM archivos_compartidos ac
              JOIN archivos a     ON a.id = ac.archivo_id
              JOIN usuarios prop  ON prop.id = ac.propietario_id
              WHERE a.en_papelera = 0) AS v';
        $stmt = $pdo->prepare(
            "SELECT archivo_id AS id, NULL AS carpeta_id, archivo_nombre AS nombre,
                    archivo_tipo AS tipo, mime, tamano, 0 AS destacado, 1 AS compartido,
                    0 AS en_papelera, propietario_nombre AS propietario,
                    permiso, DATE(fecha_compartido) AS fecha
             FROM $origen
             WHERE usuario_destino_id = :usuario
             ORDER BY fecha_compartido DESC"
        );
        $stmt->execute(['usuario' => $usuarioId]);
        return $stmt->fetchAll();
    }

    // historial que llenan los TRIGGERS en bitacora_auditoria
    public static function bitacora(PDO $pdo, int $usuarioId): array
    {
        $stmt = $pdo->prepare(
            'SELECT id, tabla_afectada, accion, registro_id, descripcion, fecha_evento
             FROM bitacora_auditoria
             WHERE usuario_id = :usuario
             ORDER BY fecha_evento DESC
             LIMIT 25'
        );
        $stmt->execute(['usuario' => $usuarioId]);
        return $stmt->fetchAll();
    }

    // true si el archivo es del usuario
    public static function esDueno(PDO $pdo, int $id, int $usuarioId): bool
    {
        $stmt = $pdo->prepare('SELECT id FROM archivos WHERE id = :id AND usuario_id = :uid');
        $stmt->execute(['id' => $id, 'uid' => $usuarioId]);
        return (bool) $stmt->fetch();
    }

    // true si es una carpeta del usuario
    public static function esCarpetaPropia(PDO $pdo, int $carpetaId, int $usuarioId): bool
    {
        $stmt = $pdo->prepare("SELECT id FROM archivos WHERE id = :cid AND usuario_id = :uid AND tipo = 'carpeta' LIMIT 1");
        $stmt->execute(['cid' => $carpetaId, 'uid' => $usuarioId]);
        return (bool) $stmt->fetch();
    }

    // PROCEDIMIENTO sp_compartir_archivo (si el correo no existe, lanza SIGNAL 45000)
    public static function compartir(PDO $pdo, int $archivoId, int $usuarioId, string $correo, string $permiso): void
    {
        if (!objetosBd()) {
            // los mismos pasos que el procedimiento
            $buscar = $pdo->prepare('SELECT id FROM usuarios WHERE correo = :correo AND activo = 1 LIMIT 1');
            $buscar->execute(['correo' => $correo]);
            $destinoId = $buscar->fetchColumn();
            if (!$destinoId) {
                throw errorRegla('No se encontró ningún usuario activo con ese correo.');
            }
            $pdo->prepare(
                'INSERT INTO archivos_compartidos (archivo_id, propietario_id, usuario_destino_id, permiso)
                 VALUES (:aid, :pid, :dest, :permiso)
                 ON DUPLICATE KEY UPDATE permiso = VALUES(permiso)'
            )->execute(['aid' => $archivoId, 'pid' => $usuarioId, 'dest' => $destinoId, 'permiso' => $permiso]);
            $pdo->prepare('UPDATE archivos SET compartido = 1 WHERE id = :aid AND usuario_id = :pid')
                ->execute(['aid' => $archivoId, 'pid' => $usuarioId]);
            return;
        }
        $stmt = $pdo->prepare('CALL sp_compartir_archivo(:aid, :pid, :correo, :permiso)');
        $stmt->execute(['aid' => $archivoId, 'pid' => $usuarioId, 'correo' => $correo, 'permiso' => $permiso]);
        $stmt->closeCursor();
    }

    // PROCEDIMIENTO sp_subir_archivo: revisa el limite del plan e inserta (dispara el TRIGGER de INSERT).
    // Regresa el id nuevo (parametro de salida @nuevo_id)
    public static function crear(PDO $pdo, int $usuarioId, array $datos): int
    {
        $valores = [
            'uid'      => $usuarioId,
            'cid'      => $datos['carpeta_id'],
            'nombre'   => $datos['nombre'],
            'tipo'     => $datos['tipo'],
            'mime'     => $datos['mime'],
            'tamano'   => $datos['tamano'],
            'guardado' => $datos['nombre_guardado'],
        ];

        if (objetosBd()) {
            $stmt = $pdo->prepare('CALL sp_subir_archivo(:uid, :cid, :nombre, :tipo, :mime, :tamano, :guardado, @nuevo_id)');
            $stmt->execute($valores);
            $stmt->closeCursor();
            $nuevoId = (int) $pdo->query('SELECT @nuevo_id')->fetchColumn();
        } else {
            // los mismos pasos que el procedimiento: revisar el limite del plan y luego insertar
            $espacio = $pdo->prepare(
                'SELECT IFNULL(SUM(a.tamano), 0) AS usados, p.limite_gb * 1073741824 AS limite
                 FROM usuarios u
                 JOIN planes p ON p.id = u.plan_id
                 LEFT JOIN archivos a ON a.usuario_id = u.id
                 WHERE u.id = :uid
                 GROUP BY p.limite_gb'
            );
            $espacio->execute(['uid' => $usuarioId]);
            $fila = $espacio->fetch();
            if (!$fila || $fila['usados'] + $datos['tamano'] > $fila['limite']) {
                throw errorRegla('Almacenamiento lleno: el archivo supera el límite de tu plan actual.');
            }
            $pdo->prepare(
                'INSERT INTO archivos (usuario_id, carpeta_id, nombre, tipo, mime, tamano, nombre_guardado)
                 VALUES (:uid, :cid, :nombre, :tipo, :mime, :tamano, :guardado)'
            )->execute($valores);
            $nuevoId = (int) $pdo->lastInsertId();
            self::registrar($pdo, 'INSERT', $nuevoId, $usuarioId, 'Creó "' . $datos['nombre'] . '" (' . $datos['tipo'] . ')');
        }

        // destacado / compartido marcados al crear
        if ($datos['destacado'] || $datos['compartido']) {
            $pdo->prepare('UPDATE archivos SET destacado = :d, compartido = :c WHERE id = :id')
                ->execute(['d' => $datos['destacado'], 'c' => $datos['compartido'], 'id' => $nuevoId]);
        }
        return $nuevoId;
    }

    // tipo actual del archivo, o null si no es del usuario
    public static function tipoDe(PDO $pdo, int $id, int $usuarioId): ?string
    {
        $stmt = $pdo->prepare('SELECT tipo FROM archivos WHERE id = :id AND usuario_id = :usuario');
        $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);
        $tipo = $stmt->fetchColumn();
        return $tipo === false ? null : $tipo;
    }

    // cambia nombre y tipo (dispara el TRIGGER de UPDATE)
    public static function renombrar(PDO $pdo, int $id, int $usuarioId, string $nombre, string $tipo): void
    {
        $antes = self::antes($pdo, $id, $usuarioId);
        $pdo->prepare('UPDATE archivos SET nombre = :nombre, tipo = :tipo WHERE id = :id AND usuario_id = :usuario')
            ->execute(['nombre' => $nombre, 'tipo' => $tipo, 'id' => $id, 'usuario' => $usuarioId]);
        if ($antes && $antes['nombre'] !== $nombre) {
            self::registrar($pdo, 'UPDATE', $id, $usuarioId, 'Renombró "' . $antes['nombre'] . '" a "' . $nombre . '"');
        }
    }

    // carpeta destino valida (mia, carpeta, fuera de la papelera): regresa su carpeta padre o false
    public static function padreDeCarpetaDestino(PDO $pdo, int $carpetaId, int $usuarioId)
    {
        $stmt = $pdo->prepare(
            "SELECT carpeta_id FROM archivos
             WHERE id = :cid AND usuario_id = :uid AND tipo = 'carpeta' AND en_papelera = 0"
        );
        $stmt->execute(['cid' => $carpetaId, 'uid' => $usuarioId]);
        $fila = $stmt->fetch();
        return $fila ? $fila['carpeta_id'] : false;
    }

    // carpeta padre de cualquier elemento (null = Mi unidad)
    public static function padreDe(PDO $pdo, int $id): ?int
    {
        $stmt = $pdo->prepare('SELECT carpeta_id FROM archivos WHERE id = :cid');
        $stmt->execute(['cid' => $id]);
        $padre = $stmt->fetchColumn();
        return ($padre === false || $padre === null) ? null : (int) $padre;
    }

    // cambios rapidos: destacado, en_papelera, compartido, carpeta_id (nombres fijos que arma el controlador)
    public static function actualizarCampos(PDO $pdo, int $id, int $usuarioId, array $campos): void
    {
        $antes = self::antes($pdo, $id, $usuarioId);
        $sets = [];
        foreach (array_keys($campos) as $campo) {
            $sets[] = "$campo = :$campo";
        }
        $campos['id'] = $id;
        $campos['usuario'] = $usuarioId;
        $pdo->prepare('UPDATE archivos SET ' . implode(', ', $sets) . ' WHERE id = :id AND usuario_id = :usuario')
            ->execute($campos);

        if ($antes && array_key_exists('en_papelera', $campos) && (int) $antes['en_papelera'] !== (int) $campos['en_papelera']) {
            $texto = $campos['en_papelera'] ? 'Movió a la papelera: "' : 'Restauró de la papelera: "';
            self::registrar($pdo, 'UPDATE', $id, $usuarioId, $texto . $antes['nombre'] . '"');
        }
    }

    // cuantos elementos hay dentro de una carpeta
    public static function contarHijos(PDO $pdo, int $id): int
    {
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM archivos WHERE carpeta_id = :id');
        $stmt->execute(['id' => $id]);
        return (int) $stmt->fetchColumn();
    }

    // nombre en el disco de un archivo mio (null si es carpeta o no existe)
    public static function nombreEnDisco(PDO $pdo, int $id, int $usuarioId): ?string
    {
        $stmt = $pdo->prepare('SELECT nombre_guardado FROM archivos WHERE id = :id AND usuario_id = :usuario');
        $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);
        return $stmt->fetchColumn() ?: null;
    }

    // borra uno (dispara el TRIGGER de DELETE); regresa cuantos borro (0 = no era mio)
    public static function eliminar(PDO $pdo, int $id, int $usuarioId): int
    {
        $antes = self::antes($pdo, $id, $usuarioId);
        $stmt = $pdo->prepare('DELETE FROM archivos WHERE id = :id AND usuario_id = :usuario');
        $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);
        $borrados = $stmt->rowCount();
        if ($antes && $borrados > 0) {
            self::registrar($pdo, 'DELETE', $id, $usuarioId, 'Eliminó definitivamente: "' . $antes['nombre'] . '"');
        }
        return $borrados;
    }

    // nombres en disco de todos los archivos de un usuario (al borrar su cuenta)
    public static function nombresEnDiscoDeUsuario(PDO $pdo, int $usuarioId): array
    {
        $stmt = $pdo->prepare('SELECT nombre_guardado FROM archivos WHERE usuario_id = :id AND nombre_guardado IS NOT NULL');
        $stmt->execute(['id' => $usuarioId]);
        return $stmt->fetchAll(PDO::FETCH_COLUMN);
    }

    // espacio total usado en el sitio (resumen del panel)
    public static function espacioTotal(PDO $pdo): int
    {
        return (int) $pdo->query('SELECT COALESCE(SUM(tamano), 0) FROM archivos')->fetchColumn();
    }

    // archivo que puedo descargar: mio o compartido conmigo (:yo y :yo2 valen lo mismo)
    public static function buscarParaDescargar(PDO $pdo, int $id, int $usuarioId): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT a.nombre, a.tipo, a.mime, a.nombre_guardado
             FROM archivos a
             WHERE a.id = :id
               AND (a.usuario_id = :yo
                    OR EXISTS (SELECT 1 FROM archivos_compartidos c
                               WHERE c.archivo_id = a.id AND c.usuario_destino_id = :yo2))'
        );
        $stmt->execute(['id' => $id, 'yo' => $usuarioId, 'yo2' => $usuarioId]);
        return $stmt->fetch() ?: null;
    }

    // nombres en disco de todo lo que esta en mi papelera
    public static function nombresEnDiscoPapelera(PDO $pdo, int $usuarioId): array
    {
        $stmt = $pdo->prepare(
            'SELECT nombre_guardado FROM archivos
             WHERE usuario_id = :usuario AND en_papelera = 1 AND nombre_guardado IS NOT NULL'
        );
        $stmt->execute(['usuario' => $usuarioId]);
        return $stmt->fetchAll(PDO::FETCH_COLUMN);
    }

    // vacia la papelera; se repite por si hay carpetas dentro de carpetas (ON DELETE RESTRICT)
    public static function vaciarPapelera(PDO $pdo, int $usuarioId): int
    {
        // sin triggers: se guardan antes los nombres para la bitacora
        $enPapelera = [];
        if (!objetosBd()) {
            $lista = $pdo->prepare('SELECT id, nombre FROM archivos WHERE usuario_id = :usuario AND en_papelera = 1');
            $lista->execute(['usuario' => $usuarioId]);
            $enPapelera = $lista->fetchAll();
        }

        $stmt = $pdo->prepare(
            'DELETE FROM archivos
             WHERE usuario_id = :usuario AND en_papelera = 1
             ORDER BY carpeta_id IS NULL ASC'
        );
        $eliminados = 0;
        do {
            $stmt->execute(['usuario' => $usuarioId]);
            $borradosAhora = $stmt->rowCount();
            $eliminados += $borradosAhora;
        } while ($borradosAhora > 0);

        foreach ($enPapelera as $fila) {
            self::registrar($pdo, 'DELETE', (int) $fila['id'], $usuarioId, 'Eliminó definitivamente: "' . $fila['nombre'] . '"');
        }
        return $eliminados;
    }

    // deja de compartir (dispara trg_compartidos_after_delete); regresa cuantos borro
    public static function dejarDeCompartir(PDO $pdo, int $id, int $usuarioId): int
    {
        $stmt = $pdo->prepare('DELETE FROM archivos_compartidos WHERE archivo_id = :id AND propietario_id = :usuario');
        $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);
        $borrados = $stmt->rowCount();

        // lo que hace trg_compartidos_after_delete: si ya no se comparte con nadie, se apaga la marca
        if (!objetosBd() && $borrados > 0) {
            $pdo->prepare(
                'UPDATE archivos SET compartido = 0
                 WHERE id = :id AND NOT EXISTS (SELECT 1 FROM archivos_compartidos WHERE archivo_id = :id2)'
            )->execute(['id' => $id, 'id2' => $id]);
        }
        return $borrados;
    }
}
