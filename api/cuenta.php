<?php
// Mi cuenta (configuracion.html). El id sale de la sesion, nunca de la url ni del json.

require __DIR__ . '/helpers.php';
require __DIR__ . '/db.php';

requiereSesion();
$miId = (int) $_SESSION['usuario_id'];

function datosCuenta(PDO $pdo, int $id): array
{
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
    $cuenta = $stmt->fetch();
    if (!$cuenta) {
        responder(['error' => 'Tu cuenta ya no existe.'], 404);
    }
    $cuenta['espacio_usado'] = (int) $cuenta['espacio_usado'];
    return $cuenta;
}

// revisa la contraseña actual; si esta mal corta con 401
function revisarContrasenia(PDO $pdo, int $id, string $contrasenia): void
{
    $stmt = $pdo->prepare('SELECT password_hash FROM usuarios WHERE id = :id');
    $stmt->execute(['id' => $id]);
    $hash = $stmt->fetchColumn();
    if (!$hash || !password_verify($contrasenia, $hash)) {
        responder(['error' => 'La contraseña actual no es correcta.', 'campo' => 'contrasenia'], 401);
    }
}

try {
    $pdo = conectar();
    $metodo = $_SERVER['REQUEST_METHOD'];
    $d = leerJson();

    switch ($metodo) {
        case 'GET':
            responder(datosCuenta($pdo, $miId));
            break;

        case 'POST':
            if (($_GET['accion'] ?? '') !== 'verificar') {
                responder(['error' => 'Acción no válida.'], 400);
            }
            revisarContrasenia($pdo, $miId, (string) ($d['contrasenia'] ?? ''));
            responder(['ok' => true]);
            break;

        case 'PUT':
            $cambios = [];

            if (isset($d['nombre_usuario'])) {
                $nombre = trim((string) $d['nombre_usuario']);
                if (mb_strlen($nombre) < 3 || mb_strlen($nombre) > 50) {
                    responder(['error' => 'El nombre debe tener entre 3 y 50 caracteres.', 'campo' => 'nombre_usuario'], 422);
                }
                $cambios['nombre_usuario'] = $nombre;
            }

            // correo y contraseña piden la actual otra vez
            if (isset($d['correo']) || isset($d['nueva'])) {
                revisarContrasenia($pdo, $miId, (string) ($d['contrasenia'] ?? ''));
            }

            if (isset($d['correo'])) {
                $correo = trim((string) $d['correo']);
                if (!filter_var($correo, FILTER_VALIDATE_EMAIL)) {
                    responder(['error' => 'Escribe un correo válido, por ejemplo nombre@correo.com.', 'campo' => 'correo'], 422);
                }
                $stmt = $pdo->prepare('SELECT id FROM usuarios WHERE correo = :correo AND id <> :id');
                $stmt->execute(['correo' => $correo, 'id' => $miId]);
                if ($stmt->fetch()) {
                    responder(['error' => 'Ese correo ya lo usa otra cuenta.', 'campo' => 'correo'], 422);
                }
                $cambios['correo'] = $correo;
            }

            if (isset($d['nueva'])) {
                // misma regla que el registro
                if (strlen((string) $d['nueva']) < 8 || strlen((string) $d['nueva']) > 72) {
                    responder(['error' => 'La nueva contraseña debe tener entre 8 y 72 caracteres.', 'campo' => 'nueva'], 422);
                }
                $cambios['password_hash'] = password_hash((string) $d['nueva'], PASSWORD_DEFAULT);
            }

            if (!$cambios) {
                responder(['error' => 'No hay nada que cambiar.'], 400);
            }

            $sets = [];
            foreach (array_keys($cambios) as $campo) {
                $sets[] = "$campo = :$campo";
            }
            $cambios['id'] = $miId;
            $pdo->prepare('UPDATE usuarios SET ' . implode(', ', $sets) . ' WHERE id = :id')->execute($cambios);

            if (isset($cambios['nombre_usuario'])) {
                $_SESSION['nombre_usuario'] = $cambios['nombre_usuario'];
            }
            if (isset($cambios['password_hash'])) {
                session_regenerate_id(true);
            }

            responder(datosCuenta($pdo, $miId));
            break;

        case 'DELETE':
            revisarContrasenia($pdo, $miId, (string) ($d['contrasenia'] ?? ''));

            // si es el unico admin no se puede borrar
            if (($_SESSION['rol'] ?? '') === 'admin') {
                $admins = (int) $pdo->query("SELECT COUNT(*) FROM usuarios WHERE rol = 'admin'")->fetchColumn();
                if ($admins <= 1) {
                    responder(['error' => 'Eres el único administrador: nombra a otro antes de borrar tu cuenta.'], 409);
                }
            }

            // nombres en disco antes de borrar las filas
            $enDisco = $pdo->prepare('SELECT nombre_guardado FROM archivos WHERE usuario_id = :id AND nombre_guardado IS NOT NULL');
            $enDisco->execute(['id' => $miId]);
            $nombresDisco = $enDisco->fetchAll(PDO::FETCH_COLUMN);

            $pdo->beginTransaction();
            $pdo->prepare('DELETE FROM archivos WHERE usuario_id = :id')->execute(['id' => $miId]);
            $pdo->prepare('DELETE FROM usuarios WHERE id = :id')->execute(['id' => $miId]);
            $pdo->commit();

            // ya borradas las filas, se borran los archivos reales
            foreach ($nombresDisco as $guardado) {
                @unlink(CARPETA_ARCHIVOS . '/' . basename($guardado));
            }

            // cierra la sesion por completo
            $_SESSION = [];
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
            session_destroy();

            http_response_code(204);
            exit;

        default:
            responder(['error' => 'Método no permitido'], 405);
    }
} catch (PDOException $e) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    responder(['error' => 'Error interno en la base de datos.'], 500);
}
