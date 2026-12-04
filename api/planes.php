<?php
// CONTROLADOR de planes: recibe la peticion, valida y responde. El SQL esta en modelos/Plan.php

require __DIR__ . '/helpers.php';
require __DIR__ . '/db.php';
require __DIR__ . '/modelos/Plan.php';

// ver planes es publico (ofertas, plan.html); crear, editar y borrar solo el admin
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    requiereAdmin();
}

// Busca un plan por id; responde 404 si no existe
function buscarPlan(PDO $pdo, int $id): array
{
    $plan = Plan::buscar($pdo, $id);
    if (!$plan) {
        responder(['error' => 'Plan no encontrado'], 404);
    }
    return $plan;
}

// Revisa los datos que llegan. Con $parcial = true (PATCH) solo valida los campos que vienen.
// Devuelve solo los campos válidos, listos para el SQL.
function validarPlan(PDO $pdo, array $d, bool $parcial, ?int $idActual = null): array
{
    $datos = [];

    // Validar el campo de nombre
    if (!$parcial || array_key_exists('nombre', $d)) {
        $nombre = trim((string) ($d['nombre'] ?? ''));
        if (mb_strlen($nombre) < 3 || mb_strlen($nombre) > 15) {
            responder(['error' => 'El nombre debe tener entre 3 y 15 caracteres.', 'campo' => 'nombre'], 422);
        }
        $datos['nombre'] = $nombre;
    }

    // Validar el campo de clave
    if (!$parcial || array_key_exists('clave', $d)) {
        $clave = trim((string) ($d['clave'] ?? ''));
        if (mb_strlen($clave) < 3 || mb_strlen($clave) > 10 || !preg_match('/^[a-z]{3,20}$/', $clave)) {
            responder(['error' => 'La clave debe tener de 3 a 10 letras minúsculas, sin espacios, números ni acentos (ej. "pro").', 'campo' => 'clave'], 422);
        }
        // la clave es unica (sin contar el mismo plan al editar)
        if (Plan::claveEnUso($pdo, $clave, $idActual ?? 0)) {
            responder(['error' => 'Ya existe un plan con esa clave. Elige otra.', 'campo' => 'clave'], 409);
        }
        $datos['clave'] = $clave;
    }

    // Validar el campo de precio_mensual
    if (!$parcial || array_key_exists('precio_mensual', $d)) {
        $precio = (float) ($d['precio_mensual'] ?? 0);
        if ($precio <= 0) {
            responder(['error' => 'El precio debe ser un número positivo.', 'campo' => 'precio_mensual'], 422);
        }
        $datos['precio_mensual'] = $precio;
    }

    // Validar el campo de limite_gb
    if (!$parcial || array_key_exists('limite_gb', $d)) {
        $limite = (int) ($d['limite_gb'] ?? 0);
        if ($limite <= 0) {
            responder(['error' => 'El límite de espacio debe ser un número positivo.', 'campo' => 'limite_gb'], 422);
        }
        $datos['limite_gb'] = $limite;
    }

    // Validar el campo de descripcion
    if (!$parcial || array_key_exists('descripcion', $d)) {
        $descripcion = trim((string) ($d['descripcion'] ?? ''));
        if (mb_strlen($descripcion) < 10 || mb_strlen($descripcion) > 255) {
            responder(['error' => 'La descripción debe tener entre 10 y 255 caracteres.', 'campo' => 'descripcion'], 422);
        }
        $datos['descripcion'] = $descripcion;
    }

    if(!$parcial || array_key_exists('caracteristicas', $d)) {
        $caracteristicas = trim((string) ($d['caracteristicas'] ?? ''));
        if (mb_strlen($caracteristicas) < 10 || mb_strlen($caracteristicas) > 255) {
            responder(['error' => 'Las características deben tener entre 10 y 255 caracteres.', 'campo' => 'caracteristicas'], 422);
        }
        $datos['caracteristicas'] = $caracteristicas;
    }

    if (!$parcial || array_key_exists('destacado', $d)) {
        $datos['destacado'] = (boolval($d['destacado'] ?? false)) ? 1 : 0;
    }

    if ($parcial && array_key_exists('activo', $d)) {
        $datos['activo'] = (boolval($d['activo'] ?? false)) ? 1 : 0;
    }


    return $datos;
}

try {
    $pdo    = conectar();
    $metodo = $_SERVER['REQUEST_METHOD'];
    $id     = isset($_GET['id']) ? (int) $_GET['id'] : null;

    switch ($metodo) {
        case 'GET':
            if ($id !== null) {
                responder(buscarPlan($pdo, $id));
            }

            // el publico solo ve los visibles, el admin ve todos
            if (session_status() === PHP_SESSION_NONE) {
                session_start();
            }
            $esAdmin = ($_SESSION['rol'] ?? '') === 'admin';
            responder(Plan::listar($pdo, !$esAdmin));
            break;

        case 'POST':
            $datos = validarPlan($pdo, leerJson(), false);

            $nuevoId = Plan::crear($pdo, $datos);
            responder(buscarPlan($pdo, $nuevoId), 201);
            break;

        case 'PATCH':
            if ($id === null) {
                responder(['error' => 'Falta el id del plan.'], 400);
            }
            buscarPlan($pdo, $id); // 404 si no existe

            $datos = validarPlan($pdo, leerJson(), true, $id);
            if (empty($datos)) {
                responder(['error' => 'No hay campos para actualizar.'], 400);
            }

            // solo llegan campos que paso validarPlan() (nombres fijos, no del usuario)
            Plan::actualizar($pdo, $id, $datos);

            responder(buscarPlan($pdo, $id));
            break;

        case 'DELETE':
            if ($id === null) {
                responder(['error' => 'Falta el id del plan.'], 400);
            }
            buscarPlan($pdo, $id); // 404 si no existe

            // si alguien lo usa no se borra: se oculta
            $enUso = Plan::contarUsuarios($pdo, $id);
            if ($enUso > 0) {
                responder(['error' => "Este plan lo usan $enUso usuarios. Ocúltalo en lugar de borrarlo."], 409);
            }
            Plan::eliminar($pdo, $id);

            responder(['mensaje' => 'Plan eliminado correctamente.'], 200);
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
