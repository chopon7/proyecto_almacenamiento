<?php
// MODELO de pagos: datos cifrados con AES y el procedimiento de suscripcion

class Pago
{
    // pagos con el dato sensible descifrado (AES_DECRYPT); null = todos (admin)
    public static function listar(PDO $pdo, string $llaveAes, ?int $usuarioId = null): array
    {
        $sql = 'SELECT p.id, u.nombre_usuario, pl.nombre AS plan, p.monto, p.metodo_pago,
                       CAST(AES_DECRYPT(p.dato_fiscal_cifrado, :llave) AS CHAR CHARACTER SET utf8mb4) AS dato_fiscal,
                       p.estado, p.fecha_pago
                FROM pagos p
                JOIN usuarios u ON u.id = p.usuario_id
                JOIN planes pl  ON pl.id = p.plan_id';
        $params = ['llave' => $llaveAes];
        if ($usuarioId !== null) {
            $sql .= ' WHERE p.usuario_id = :uid';
            $params['uid'] = $usuarioId;
        }
        $stmt = $pdo->prepare($sql . ' ORDER BY p.fecha_pago DESC');
        $stmt->execute($params);
        return $stmt->fetchAll();
    }

    // PROCEDIMIENTO sp_procesar_suscripcion: TRANSACCION pagos + usuarios + bitacora (con ROLLBACK si falla).
    // Regresa el id del pago (parametro de salida @pago_id)
    public static function procesarSuscripcion(PDO $pdo, int $usuarioId, int $planId, string $metodoPago,
                                               string $datoFiscal, string $llaveAes): int
    {
        $stmt = $pdo->prepare('CALL sp_procesar_suscripcion(:uid, :pid, :metodo, :dato, :llave, @pago_id)');
        $stmt->execute(['uid' => $usuarioId, 'pid' => $planId, 'metodo' => $metodoPago, 'dato' => $datoFiscal, 'llave' => $llaveAes]);
        $stmt->closeCursor();
        return (int) $pdo->query('SELECT @pago_id')->fetchColumn();
    }

    // cuantos pagos tiene un usuario (con pagos no se borra la cuenta)
    public static function contarDeUsuario(PDO $pdo, int $usuarioId): int
    {
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM pagos WHERE usuario_id = :id');
        $stmt->execute(['id' => $usuarioId]);
        return (int) $stmt->fetchColumn();
    }
}
