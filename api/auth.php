<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/db.php';

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    // Sin sesión no es un error: solo avisa que no hay nadie (las páginas públicas preguntan siempre)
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
    // 1. REGISTRO DE USUARIO + PAGO INICIAL CIFRADO (TRANSACCIÓN ACID)
    // ==========================================
    if ($action === 'register') {
        $nombre     = trim((string) ($input['nombre_usuario'] ?? ''));
        $correo     = trim((string) ($input['correo'] ?? ''));
        $password   = (string) ($input['contrasenia'] ?? '');
        $planClave  = trim((string) ($input['plan'] ?? 'basico'));
        $metodoPago = trim((string) ($input['metodo_pago'] ?? 'tarjeta'));
        $datoFiscal = trim((string) ($input['dato_fiscal'] ?? ''));
        $terminos   = !empty($input['terminos_aceptados']);

        if (mb_strlen($nombre) < 3 || mb_strlen($nombre) > 50) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'campo' => 'nombre_usuario', 'error' => 'El nombre debe tener entre 3 y 50 caracteres.']);
            exit;
        }
        if (!filter_var($correo, FILTER_VALIDATE_EMAIL) || mb_strlen($correo) > 120) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'campo' => 'correo', 'error' => 'Ingresa un correo válido (máximo 120 caracteres).']);
            exit;
        }
        // Bcrypt soporta hasta 72 bytes; validar 8..72 cumple con los límites de longitud adecuados
        if (strlen($password) < 8 || strlen($password) > 72) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'campo' => 'contrasenia', 'error' => 'La contraseña debe tener entre 8 y 72 caracteres.']);
            exit;
        }
        if (!in_array($metodoPago, ['tarjeta', 'transferencia', 'paypal'], true)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'campo' => 'metodo_pago', 'error' => 'Método de pago no válido.']);
            exit;
        }
        if (mb_strlen($datoFiscal) < 8 || mb_strlen($datoFiscal) > 100) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'campo' => 'dato_fiscal', 'error' => 'Ingresa un dato de pago válido (entre 8 y 100 caracteres).']);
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

        // Obtener id, nombre y precio_mensual real del plan desde la tabla planes
        $stmtPlan = $pdo->prepare('SELECT id, nombre, precio_mensual FROM planes WHERE clave = ? AND activo = 1 LIMIT 1');
        $stmtPlan->execute([$planClave]);
        $planFila = $stmtPlan->fetch();

        if (!$planFila) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'campo' => 'plan', 'error' => 'El plan seleccionado no es válido.']);
            exit;
        }

        // Hash seguro Bcrypt ($2y$10$..., 60 caracteres) compatible con trg_validar_hash_usuario
        $hash     = password_hash($password, PASSWORD_BCRYPT);
        $config   = require __DIR__ . '/config.php';
        $llaveAes = $config['aes_key'] ?? 'clave_secreta_temudrive_2026';

        // Operación atómica: crea usuario, registra pago cifrado con AES_ENCRYPT y guarda en bitácora
        $pdo->beginTransaction();

        // 1. Insertar usuario (dispara trg_validar_hash_usuario)
        $insertUsuario = $pdo->prepare(
            'INSERT INTO usuarios (nombre_usuario, correo, password_hash, plan_id) VALUES (?, ?, ?, ?)'
        );
        $insertUsuario->execute([$nombre, $correo, $hash, $planFila['id']]);
        $nuevoUsuarioId = (int) $pdo->lastInsertId();

        // 2. Registrar pago cifrando el dato sensible con AES_ENCRYPT
        $insertPago = $pdo->prepare(
            'INSERT INTO pagos (usuario_id, plan_id, monto, metodo_pago, dato_fiscal_cifrado, estado)
             VALUES (?, ?, ?, ?, AES_ENCRYPT(?, ?), ?)'
        );
        $insertPago->execute([
            $nuevoUsuarioId,
            $planFila['id'],
            $planFila['precio_mensual'],
            $metodoPago,
            $datoFiscal,
            $llaveAes,
            'completado'
        ]);
        $nuevoPagoId = (int) $pdo->lastInsertId();

        // 3. Registrar evento en bitacora_auditoria
        $insertBitacora = $pdo->prepare(
            'INSERT INTO bitacora_auditoria (tabla_afectada, accion, registro_id, usuario_id, descripcion)
             VALUES (?, ?, ?, ?, ?)'
        );
        $insertBitacora->execute([
            'pagos',
            'INSERT',
            $nuevoPagoId,
            $nuevoUsuarioId,
            "Registro inicial y pago del plan {$planFila['nombre']} por \${$planFila['precio_mensual']}"
        ]);

        $pdo->commit();

        http_response_code(201);
        echo json_encode(['ok' => true, 'mensaje' => 'Cuenta creada y pago registrado correctamente.']);
        exit;
    }

    // ==========================================
    // 2. INICIO DE SESIÓN
    // ==========================================
    if ($action === 'login') {
        $correo   = trim((string) ($input['correo'] ?? ''));
        $password = (string) ($input['contrasenia'] ?? '');

        if ($correo === '' || $password === '' || strlen($password) > 72) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'Correo o contraseña incorrectos.']);
            exit;
        }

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
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    // Si el trigger trg_validar_hash_usuario rechaza la inserción (SQLSTATE 45000), devuelve su mensaje
    if ($e->getCode() === '45000') {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => $e->errorInfo[2] ?? 'Error de validación de seguridad.']);
        exit;
    }
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Error interno en la base de datos.']);
}