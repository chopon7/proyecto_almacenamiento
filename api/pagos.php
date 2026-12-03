<?php
// pagos: lista descifrada y cambio de plan. CONTROLADOR; las consultas estan en modelos/Pago.php
require __DIR__ . '/helpers.php';
require __DIR__ . '/db.php';
require __DIR__ . '/modelos/Pago.php';

requiereSesion();
$usuarioId = (int) $_SESSION['usuario_id'];
$esAdmin   = ($_SESSION['rol'] ?? 'usuario') === 'admin';
$config    = require __DIR__ . '/config.php';
$llaveAes  = $config['aes_key'];

try {
    $pdo    = conectar();
    $metodo = $_SERVER['REQUEST_METHOD'];

    if ($metodo === 'GET') {
        // el admin ve todos; el usuario solo los suyos (descifrados con AES_DECRYPT)
        responder(Pago::listar($pdo, $llaveAes, $esAdmin ? null : $usuarioId));
    }

    if ($metodo === 'POST') {
        $d          = leerJson();
        $planId     = (int) ($d['plan_id'] ?? 0);
        $metodoPago = (string) ($d['metodo_pago'] ?? 'tarjeta');
        $datoFiscal = trim((string) ($d['dato_fiscal'] ?? ''));

        if (!in_array($metodoPago, ['tarjeta', 'transferencia', 'paypal'], true)) {
            responder(['error' => 'Método de pago no válido.'], 422);
        }
        if ($planId <= 0 || $datoFiscal === '' || mb_strlen($datoFiscal) > 100) {
            responder(['error' => 'Completa el plan y el dato fiscal/tarjeta correctamente.'], 422);
        }

        // Ejecuta la Transacción ACID (pagos + usuarios + bitacora_auditoria)
        $pagoId = Pago::procesarSuscripcion($pdo, $usuarioId, $planId, $metodoPago, $datoFiscal, $llaveAes);
        $_SESSION['plan_id'] = $planId;

        responder([
            'ok'      => true,
            'pago_id' => $pagoId,
            'mensaje' => 'Plan actualizado y pago cifrado correctamente.',
        ], 201);
    }

    responder(['error' => 'Método no permitido'], 405);

} catch (PDOException $e) {
    if ($e->getCode() === '45000') {
        responder(['error' => $e->errorInfo[2] ?? 'La transacción fue revertida.'], 422);
    }
    responder(['error' => 'Error interno al procesar el pago.'], 500);
}