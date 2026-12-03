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
// CONTROLADOR: valida y responde; las consultas estan en modelos/

require __DIR__ . '/helpers.php';
require __DIR__ . '/db.php';
require __DIR__ . '/modelos/Usuario.php';
require __DIR__ . '/modelos/Plan.php';
require __DIR__ . '/modelos/Archivo.php';
require __DIR__ . '/modelos/Pago.php';

requiereAdmin();

// El id del admin que está usando el panel: no se puede quitar el rol,
// suspender ni borrar a sí mismo (si no, el sitio se podría quedar sin admin).
$miId = (int) $_SESSION['usuario_id'];

// Busca un usuario por id; responde 404 si no existe
function buscarUsuario(PDO $pdo, int $id): array
{
    $usuario = Usuario::buscar($pdo, $id);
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
        if (Usuario::correoEnUso($pdo, $correo, $idActual ?? 0)) {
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
        if (!Plan::existeVisible($pdo, $planId)) {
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
                    'usuarios' => Usuario::contar($pdo),
                    'espacio'  => Archivo::espacioTotal($pdo),
                    'planes'   => Plan::contarVisibles($pdo),
                ]);
            }

            // Planes para los <select> del panel
            if (isset($_GET['planes'])) {
                responder(Plan::paraSelect($pdo));
            }

            if ($id !== null) {
                responder(buscarUsuario($pdo, $id));
            }

            responder(Usuario::listar($pdo));
            break;

        case 'POST':
            $datos = validarUsuario($pdo, leerJson(), false);

            responder(buscarUsuario($pdo, Usuario::crear($pdo, $datos)), 201);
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

            // solo llegan campos que paso validarUsuario() (nombres fijos, no del usuario)
            Usuario::actualizar($pdo, $id, $datos);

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

            // con pagos no se borra (historial financiero, la base lo protege con RESTRICT): se suspende
            if (Pago::contarDeUsuario($pdo, $id) > 0) {
                responder(['error' => 'Este usuario tiene pagos registrados y no se puede eliminar. Suspéndelo en Editar → Estado.'], 409);
            }

            // nombres en disco antes de borrar las filas; despues, archivos y usuario en una transaccion
            $nombresDisco = Archivo::nombresEnDiscoDeUsuario($pdo, $id);
            Usuario::eliminarConArchivos($pdo, $id);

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