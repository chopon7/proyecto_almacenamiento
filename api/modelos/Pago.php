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
        if (!objetosBd()) {
            return self::procesarSuscripcionEnPhp($pdo, $usuarioId, $planId, $metodoPago, $datoFiscal, $llaveAes);
        }
        $stmt = $pdo->prepare('CALL sp_procesar_suscripcion(:uid, :pid, :metodo, :dato, :llave, @pago_id)');
        $stmt->execute(['uid' => $usuarioId, 'pid' => $planId, 'metodo' => $metodoPago, 'dato' => $datoFiscal, 'llave' => $llaveAes]);
        $stmt->closeCursor();
        return (int) $pdo->query('SELECT @pago_id')->fetchColumn();
    }

    // la misma TRANSACCION que el procedimiento, hecha desde PHP: pago + cambio de plan + bitacora.
    // Si algo falla se hace rollBack y no queda nada a medias
    private static function procesarSuscripcionEnPhp(PDO $pdo, int $usuarioId, int $planId, string $metodoPago,
                                                     string $datoFiscal, string $llaveAes): int
    {
        $pdo->beginTransaction();
        try {
            $plan = $pdo->prepare('SELECT precio_mensual FROM planes WHERE id = :id AND activo = 1 LIMIT 1');
            $plan->execute(['id' => $planId]);
            $precio = $plan->fetchColumn();
            if ($precio === false) {
                throw errorRegla('Error: El plan seleccionado no existe o no está disponible.');
            }

            $usuario = $pdo->prepare('SELECT COUNT(*) FROM usuarios WHERE id = :id AND activo = 1');
            $usuario->execute(['id' => $usuarioId]);
            if ((int) $usuario->fetchColumn() === 0) {
                throw errorRegla('Error: El usuario no existe o está suspendido.');
            }

            $pdo->prepare(
                "INSERT INTO pagos (usuario_id, plan_id, monto, metodo_pago, dato_fiscal_cifrado, estado)
                 VALUES (:uid, :pid, :monto, :metodo, AES_ENCRYPT(:dato, :llave), 'completado')"
            )->execute(['uid' => $usuarioId, 'pid' => $planId, 'monto' => $precio, 'metodo' => $metodoPago,
                        'dato' => $datoFiscal, 'llave' => $llaveAes]);
            $pagoId = (int) $pdo->lastInsertId();

            $pdo->prepare('UPDATE usuarios SET plan_id = :pid WHERE id = :uid')
                ->execute(['pid' => $planId, 'uid' => $usuarioId]);

            $pdo->prepare(
                "INSERT INTO bitacora_auditoria (tabla_afectada, accion, registro_id, usuario_id, descripcion)
                 VALUES ('pagos', 'INSERT', :pago, :uid, :texto)"
            )->execute(['pago' => $pagoId, 'uid' => $usuarioId, 'texto' => "Contrató el plan ID $planId por \$$precio"]);

            $pdo->commit();
            return $pagoId;
        } catch (PDOException $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    // cuantos pagos tiene un usuario (con pagos no se borra la cuenta)
    public static function contarDeUsuario(PDO $pdo, int $usuarioId): int
    {
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM pagos WHERE usuario_id = :id');
        $stmt->execute(['id' => $usuarioId]);
        return (int) $stmt->fetchColumn();
    }
}
