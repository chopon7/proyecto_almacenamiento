<?php
// MODELO de archivos y carpetas: solo consultas a la base (tablas, vista, procedimientos).
// No valida ni responde: eso lo hace api/archivos.php

class Archivo
{
    // columnas que la pagina necesita de cada archivo
    private const COLUMNAS = "id, carpeta_id, nombre, tipo, mime, tamano, destacado, compartido, en_papelera,
                              'Tú' AS propietario, DATE(creado) AS fecha";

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
        $stmt = $pdo->prepare(
            "SELECT archivo_id AS id, NULL AS carpeta_id, archivo_nombre AS nombre,
                    archivo_tipo AS tipo, mime, tamano, 0 AS destacado, 1 AS compartido,
                    0 AS en_papelera, propietario_nombre AS propietario,
                    permiso, DATE(fecha_compartido) AS fecha
             FROM vw_archivos_compartidos_detalle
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
        $stmt = $pdo->prepare('CALL sp_compartir_archivo(:aid, :pid, :correo, :permiso)');
        $stmt->execute(['aid' => $archivoId, 'pid' => $usuarioId, 'correo' => $correo, 'permiso' => $permiso]);
        $stmt->closeCursor();
    }

    // PROCEDIMIENTO sp_subir_archivo: revisa el limite del plan e inserta (dispara el TRIGGER de INSERT).
    // Regresa el id nuevo (parametro de salida @nuevo_id)
    public static function crear(PDO $pdo, int $usuarioId, array $datos): int
    {
        $stmt = $pdo->prepare('CALL sp_subir_archivo(:uid, :cid, :nombre, :tipo, :mime, :tamano, :guardado, @nuevo_id)');
        $stmt->execute([
            'uid'      => $usuarioId,
            'cid'      => $datos['carpeta_id'],
            'nombre'   => $datos['nombre'],
            'tipo'     => $datos['tipo'],
            'mime'     => $datos['mime'],
            'tamano'   => $datos['tamano'],
            'guardado' => $datos['nombre_guardado'],
        ]);
        $stmt->closeCursor();
        $nuevoId = (int) $pdo->query('SELECT @nuevo_id')->fetchColumn();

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
        $pdo->prepare('UPDATE archivos SET nombre = :nombre, tipo = :tipo WHERE id = :id AND usuario_id = :usuario')
            ->execute(['nombre' => $nombre, 'tipo' => $tipo, 'id' => $id, 'usuario' => $usuarioId]);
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
        $sets = [];
        foreach (array_keys($campos) as $campo) {
            $sets[] = "$campo = :$campo";
        }
        $campos['id'] = $id;
        $campos['usuario'] = $usuarioId;
        $pdo->prepare('UPDATE archivos SET ' . implode(', ', $sets) . ' WHERE id = :id AND usuario_id = :usuario')
            ->execute($campos);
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
        $stmt = $pdo->prepare('DELETE FROM archivos WHERE id = :id AND usuario_id = :usuario');
        $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);
        return $stmt->rowCount();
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
        return $eliminados;
    }

    // deja de compartir (dispara trg_compartidos_after_delete); regresa cuantos borro
    public static function dejarDeCompartir(PDO $pdo, int $id, int $usuarioId): int
    {
        $stmt = $pdo->prepare('DELETE FROM archivos_compartidos WHERE archivo_id = :id AND propietario_id = :usuario');
        $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);
        return $stmt->rowCount();
    }
}
