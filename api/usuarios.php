<?php
// API de usuarios para el panel de administración (pages/admin/).
// Solo la puede usar un administrador: requiereAdmin() corta con 401/403.
//
//   GET    usuarios.php              → lista de usuarios (sin contraseña)
//   GET    usuarios.php?id=2         → un usuario
//   GET    usuarios.php?resumen=1    → { usuarios, espacio, planes } para admin/index.html
//   GET    usuarios.php?planes=1     → planes activos (para los <select>)
//   POST   usuarios.php              → crear usuario      (JSON: nombre_usuario, correo, contrasenia, plan_id, rol)
//   PATCH  usuarios.php?id=2         → editar usuario     (JSON: nombre_usuario, correo, contrasenia?, plan_id, rol, activo)
//   DELETE usuarios.php?id=2         → eliminar usuario y sus archivos
//
// Respuestas: el dato en JSON si sale bien; { "error": "..." } con su código HTTP si no.

require __DIR__ . '/helpers.php';
require __DIR__ . '/db.php';

requiereAdmin();

// El id del admin que está usando el panel: no se puede quitar el rol,
// suspender ni borrar a sí mismo (si no, el sitio se podría quedar sin admin).
$miId = (int) $_SESSION['usuario_id'];

// Todos los datos de un usuario MENOS password_hash, con su plan y el espacio que usa
const SQL_USUARIOS = '
    SELECT u.id, u.nombre_usuario, u.correo, u.rol, u.activo, u.fecha_registro,
           u.plan_id, p.nombre AS plan_nombre, p.limite_gb, p.precio_mensual,
           (SELECT COALESCE(SUM(a.tamano), 0) FROM archivos a WHERE a.usuario_id = u.id) AS espacio_usado
    FROM usuarios u
    JOIN planes p ON p.id = u.plan_id';

// Busca un usuario por id; responde 404 si no existe
function buscarUsuario(PDO $pdo, int $id): array
{
    $stmt = $pdo->prepare(SQL_USUARIOS . ' WHERE u.id = :id');
    $stmt->execute(['id' => $id]);
    $usuario = $stmt->fetch();
    if (!$usuario) {
        responder(['error' => 'Usuario no encontrado'], 404);
    }
    return $usuario;
}

// Revisa los datos que llegan. Con $parcial = true (PATCH) solo valida los campos que vienen.
// Devuelve solo los campos válidos, listos para el SQL.
function validarUsuario(PDO $pdo, array $d, bool $parcial, ?int $idActual = null): array
{
    $datos = [];

    if (!$parcial || array_key_exists('nombre_usuario', $d)) {
        $nombre = trim((string) ($d['nombre_usuario'] ?? ''));
        if (mb_strlen($nombre) < 3 || mb_strlen($nombre) > 50) {
            responder(['error' => 'El nombre debe tener entre 3 y 50 caracteres.', 'campo' => 'nombre_usuario'], 422);
        }
        $datos['nombre_usuario'] = $nombre;
    }

    if (!$parcial || array_key_exists('correo', $d)) {
        $correo = trim((string) ($d['correo'] ?? ''));
        if (!filter_var($correo, FILTER_VALIDATE_EMAIL) || mb_strlen($correo) > 120) {
            responder(['error' => 'Ingresa un correo válido.', 'campo' => 'correo'], 422);
        }
        // El correo no se puede repetir (sin contar al mismo usuario que se edita)
        $stmt = $pdo->prepare('SELECT id FROM usuarios WHERE correo = :correo AND id <> :id LIMIT 1');
        $stmt->execute(['correo' => $correo, 'id' => $idActual ?? 0]);
        if ($stmt->fetch()) {
            responder(['error' => 'Este correo ya está registrado.', 'campo' => 'correo'], 409);
        }
        $datos['correo'] = $correo;
    }

    // Hash de contraseña:
    // - En POST (!$parcial) es obligatoria.
    // - En PATCH ($parcial) es opcional; solo se actualiza si se envía no vacía.
    $vieneContrasenia = array_key_exists('contrasenia', $d) && (string) $d['contrasenia'] !== '';

    if (!$parcial || $vieneContrasenia) {
        $contrasenia = (string) ($d['contrasenia'] ?? '');
        $longitud = strlen($contrasenia);

        // Bcrypt admite hasta 72 bytes; validar 8..72 evita truncamiento silencioso
        if ($longitud < 8 || $longitud > 72) {
            responder([
                'error' => 'La contraseña debe tener entre 8 y 72 caracteres.',
                'campo' => 'contrasenia'
            ], 422);
        }

        // Genera hash Bcrypt ($2y$10$..., 60 caracteres) antes de persistir en BD
        $datos['password_hash'] = password_hash($contrasenia, PASSWORD_BCRYPT);
    }

    if (!$parcial || array_key_exists('plan_id', $d)) {
        $planId = (int) ($d['plan_id'] ?? 0);
        $stmt = $pdo->prepare('SELECT id FROM planes WHERE id = :id AND activo = 1');
        $stmt->execute(['id' => $planId]);
        if (!$stmt->fetch()) {
            responder(['error' => 'El plan seleccionado no es válido.', 'campo' => 'plan_id'], 422);
        }
        $datos['plan_id'] = $planId;
    }

    if (!$parcial || array_key_exists('rol', $d)) {
        $rol = (string) ($d['rol'] ?? 'usuario');
        if (!in_array($rol, ['usuario', 'admin'], true)) {
            responder(['error' => 'El rol no es válido.', 'campo' => 'rol'], 422);
        }
        $datos['rol'] = $rol;
    }

    if ($parcial && array_key_exists('activo', $d)) {
        $datos['activo'] = (int) $d['activo'] === 1 ? 1 : 0;
    }

    return $datos;
}

try {
    $pdo    = conectar();
    $metodo = $_SERVER['REQUEST_METHOD'];
    $id     = isset($_GET['id']) ? (int) $_GET['id'] : null;

    switch ($metodo) {
        case 'GET':
            // Los 3 números del Resumen
            if (isset($_GET['resumen'])) {
                responder([
                    'usuarios' => (int) $pdo->query('SELECT COUNT(*) FROM usuarios')->fetchColumn(),
                    'espacio'  => (int) $pdo->query('SELECT COALESCE(SUM(tamano), 0) FROM archivos')->fetchColumn(),
                    'planes'   => (int) $pdo->query('SELECT COUNT(*) FROM planes WHERE activo = 1')->fetchColumn(),
                ]);
            }

            // Planes para los <select> del panel
            if (isset($_GET['planes'])) {
                $planes = $pdo->query(
                    'SELECT id, clave, nombre, limite_gb, precio_mensual FROM planes WHERE activo = 1 ORDER BY orden'
                )->fetchAll();
                responder($planes);
            }

            if ($id !== null) {
                responder(buscarUsuario($pdo, $id));
            }

            responder($pdo->query(SQL_USUARIOS . ' ORDER BY u.id')->fetchAll());
            break;

        case 'POST':
            $datos = validarUsuario($pdo, leerJson(), false);

            $stmt = $pdo->prepare(
                'INSERT INTO usuarios (nombre_usuario, correo, password_hash, rol, plan_id)
                 VALUES (:nombre_usuario, :correo, :password_hash, :rol, :plan_id)'
            );
            $stmt->execute($datos);

            responder(buscarUsuario($pdo, (int) $pdo->lastInsertId()), 201);
            break;

        case 'PATCH':
            if ($id === null) {
                responder(['error' => 'Falta el id del usuario.'], 400);
            }
            buscarUsuario($pdo, $id); // 404 si no existe

            $datos = validarUsuario($pdo, leerJson(), true, $id);
            if (empty($datos)) {
                responder(['error' => 'No hay campos para actualizar.'], 400);
            }

            // Protección: el admin no se quita el rol ni se suspende a sí mismo
            if ($id === $miId && (($datos['rol'] ?? 'admin') !== 'admin' || ($datos['activo'] ?? 1) !== 1)) {
                responder(['error' => 'No puedes quitarte el rol de administrador ni suspender tu propia cuenta.'], 403);
            }

            // Solo se arman los "campo = :campo" de los datos que pasaron la validación (nombres fijos, no del usuario)
            $sets = [];
            foreach (array_keys($datos) as $campo) {
                $sets[] = "$campo = :$campo";
            }
            $datos['id'] = $id;
            $stmt = $pdo->prepare('UPDATE usuarios SET ' . implode(', ', $sets) . ' WHERE id = :id');
            $stmt->execute($datos);

            // Si el admin cambió su propio nombre, el header lo debe mostrar
            if ($id === $miId && isset($datos['nombre_usuario'])) {
                $_SESSION['nombre_usuario'] = $datos['nombre_usuario'];
            }

            responder(buscarUsuario($pdo, $id));
            break;

        case 'DELETE':
            if ($id === null) {
                responder(['error' => 'Falta el id del usuario.'], 400);
            }
            if ($id === $miId) {
                responder(['error' => 'No puedes eliminar tu propia cuenta.'], 403);
            }
            buscarUsuario($pdo, $id); // 404 si no existe

            // Primero sus archivos y luego el usuario: las dos cosas o ninguna
            // nombres en disco antes de borrar las filas
            $enDisco = $pdo->prepare('SELECT nombre_guardado FROM archivos WHERE usuario_id = :id AND nombre_guardado IS NOT NULL');
            $enDisco->execute(['id' => $id]);
            $nombresDisco = $enDisco->fetchAll(PDO::FETCH_COLUMN);

            $pdo->beginTransaction();
            $pdo->prepare('DELETE FROM archivos WHERE usuario_id = :id')->execute(['id' => $id]);
            $pdo->prepare('DELETE FROM usuarios WHERE id = :id')->execute(['id' => $id]);
            $pdo->commit();

            // ya borradas las filas, se borran los archivos reales
            foreach ($nombresDisco as $guardado) {
                @unlink(CARPETA_ARCHIVOS . '/' . basename($guardado));
            }

            responder(['mensaje' => 'Usuario eliminado correctamente.']);
            break;

        default:
            responder(['error' => 'Método no permitido'], 405);
    }
} catch (PDOException $e) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    responder(['error' => 'Error interno en la base de datos.'], 500);
}