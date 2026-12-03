<?php
// api/pagos.php
require __DIR__ . '/helpers.php';
require __DIR__ . '/db.php';

requiereSesion();
$usuarioId = (int) $_SESSION['usuario_id'];
$esAdmin   = ($_SESSION['rol'] ?? 'usuario') === 'admin';
$config    = require __DIR__ . '/config.php';
$llaveAes  = $config['aes_key'];

try {
    $pdo    = conectar();
    $metodo = $_SERVER['REQUEST_METHOD'];

    if ($metodo === 'GET') {
        // Descifra los datos fiscales/tarjeta con AES_DECRYPT
        $sql = 'SELECT p.id, u.nombre_usuario, pl.nombre AS plan, p.monto, p.metodo_pago,
                       CAST(AES_DECRYPT(p.dato_fiscal_cifrado, :llave) AS CHAR CHARACTER SET utf8mb4) AS dato_fiscal,
                       p.estado, p.fecha_pago
                FROM pagos p
                JOIN usuarios u ON u.id = p.usuario_id
                JOIN planes pl  ON pl.id = p.plan_id';

        if ($esAdmin) {
            $stmt = $pdo->prepare($sql . ' ORDER BY p.fecha_pago DESC');
            $stmt->execute(['llave' => $llaveAes]);
        } else {
            $stmt = $pdo->prepare($sql . ' WHERE p.usuario_id = :uid ORDER BY p.fecha_pago DESC');
            $stmt->execute(['llave' => $llaveAes, 'uid' => $usuarioId]);
        }
        responder($stmt->fetchAll());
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
        $stmt = $pdo->prepare(
            'CALL sp_procesar_suscripcion(:uid, :pid, :metodo, :dato, :llave, @pago_id)'
        );
        $stmt->execute([
            'uid'    => $usuarioId,
            'pid'    => $planId,
            'metodo' => $metodoPago,
            'dato'   => $datoFiscal,
            'llave'  => $llaveAes,
        ]);
        $stmt->closeCursor();

        $pagoId = (int) $pdo->query('SELECT @pago_id')->fetchColumn();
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