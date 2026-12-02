<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/db.php';

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    // sin sesion no es un error: solo avisa que no hay nadie (las paginas publicas preguntan siempre)
    if (!isset($_SESSION['usuario_id'])) {
        echo json_encode(['ok' => true, 'autenticado' => false]);
        exit;
    }

    echo json_encode([
        'ok' => true,
        'autenticado' => true,
        'usuario' => [
            'id'     => $_SESSION['usuario_id'],
            'nombre' => $_SESSION['nombre_usuario'],
            'plan'   => $_SESSION['plan_id'],
            'rol'    => $_SESSION['rol']
        ]
    ]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Método no permitido']);
    exit;
}

$input  = json_decode(file_get_contents('php://input'), true) ?? $_POST;
$action = $input['action'] ?? '';

// ==========================================
// 0. CERRAR SESIÓN (no necesita la base de datos, va antes del try)
// ==========================================
if ($action === 'logout') {
    $_SESSION = [];
    // Borra también la cookie de la sesión en el navegador
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
    }
    session_destroy();
    echo json_encode(['ok' => true, 'mensaje' => 'Sesión cerrada correctamente.']);
    exit;
}

try {   
    $pdo = conectar();

    // ==========================================
    // 1. REGISTRO DE USUARIO
    // ==========================================
    if ($action === 'register') {
        $nombre   = trim($input['nombre_usuario'] ?? '');
        $correo   = trim($input['correo'] ?? '');
        $password = $input['contrasenia'] ?? '';
        $planClave = trim($input['plan'] ?? 'basico');
        $terminos = !empty($input['terminos_aceptados']);

        if (mb_strlen($nombre) < 3) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'campo' => 'nombre_usuario', 'error' => 'El nombre debe tener al menos 3 caracteres.']);
            exit;
        }
        if (!filter_var($correo, FILTER_VALIDATE_EMAIL)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'campo' => 'correo', 'error' => 'Ingresa un correo válido.']);
            exit;
        }
        if (strlen($password) < 8) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'campo' => 'contrasenia', 'error' => 'La contraseña debe tener al menos 8 caracteres.']);
            exit;
        }
        if (!$terminos) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'campo' => 'terminos_aceptados', 'error' => 'Debes aceptar los términos y condiciones.']);
            exit;
        }

        // Verificar correo duplicado
        $stmtCorreo = $pdo->prepare('SELECT id FROM usuarios WHERE correo = ? LIMIT 1');
        $stmtCorreo->execute([$correo]);
        if ($stmtCorreo->fetch()) {
            http_response_code(409);
            echo json_encode(['ok' => false, 'campo' => 'correo', 'error' => 'Este correo ya está registrado.']);
            exit;
        }

        // Obtener el plan_id real desde la tabla planes usando su clave ('basico', 'pro', 'master')
        $stmtPlan = $pdo->prepare('SELECT id FROM planes WHERE clave = ? AND activo = 1 LIMIT 1');
        $stmtPlan->execute([$planClave]);
        $planFila = $stmtPlan->fetch();

        if (!$planFila) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'campo' => 'plan', 'error' => 'El plan seleccionado no es válido.']);
            exit;
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);

        $insert = $pdo->prepare(
            'INSERT INTO usuarios (nombre_usuario, correo, password_hash, plan_id) VALUES (?, ?, ?, ?)'
        );
        $insert->execute([$nombre, $correo, $hash, $planFila['id']]);

        http_response_code(201);
        echo json_encode(['ok' => true, 'mensaje' => 'Cuenta creada correctamente.']);
        exit;
    }

    // ==========================================
    // 2. INICIO DE SESIÓN
    // ==========================================
    if ($action === 'login') {
        $correo   = trim($input['correo'] ?? '');
        $password = $input['contrasenia'] ?? '';

        $stmt = $pdo->prepare(
            'SELECT id, nombre_usuario, correo, password_hash, rol, plan_id, activo
             FROM usuarios
             WHERE correo = ?
             LIMIT 1'
        );
        $stmt->execute([$correo]);
        $usuario = $stmt->fetch();

        if (!$usuario || !password_verify($password, $usuario['password_hash'])) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'Correo o contraseña incorrectos.']);
            exit;
        }

        if ((int)$usuario['activo'] !== 1) {
            http_response_code(403);
            echo json_encode(['ok' => false, 'error' => 'Tu cuenta se encuentra suspendida.']);
            exit;
        }

        session_regenerate_id(true);
        $_SESSION['usuario_id']     = $usuario['id'];
        $_SESSION['nombre_usuario'] = $usuario['nombre_usuario'];
        $_SESSION['rol']            = $usuario['rol'];
        $_SESSION['plan_id']        = $usuario['plan_id'];

        echo json_encode([
            'ok' => true,
            'mensaje' => 'Bienvenido, ' . $usuario['nombre_usuario'],
            'usuario' => [
                'id'             => $usuario['id'],
                'nombre_usuario' => $usuario['nombre_usuario'],
                'correo'         => $usuario['correo'],
                'rol'            => $usuario['rol'],
                'plan_id'        => $usuario['plan_id']
            ]
        ]);
        exit;
    }

    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Acción no válida.']);

} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Error interno en la base de datos.']);
}
