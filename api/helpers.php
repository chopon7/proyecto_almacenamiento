<?php

function responder($datos, int $codigo = 200): void
{
    http_response_code($codigo);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($datos, JSON_UNESCAPED_UNICODE);
    exit;
}

// Lee el cuerpo JSON de la petición. Devuelve [] si viene vacío o inválido.
function leerJson(): array
{
    $datos = json_decode(file_get_contents('php://input'), true);
    return is_array($datos) ? $datos : [];
}

// Corta la petición con 401 si nadie inició sesión.
// Usa las mismas claves que guarda el login de auth.php.
function requiereSesion(): void
{
    if (session_status() === PHP_SESSION_NONE) {
        session_start();
    }
    if (!isset($_SESSION['usuario_id'])) {
        responder(['error' => 'No autenticado'], 401);
    }
}

// Corta la petición con 403 si el usuario no es administrador.
function requiereAdmin(): void
{
    requiereSesion();
    if (($_SESSION['rol'] ?? '') !== 'admin') {
        responder(['error' => 'No autorizado'], 403);
    }
}

// carpeta de los archivos subidos (la usan archivos, descargar, cuenta y usuarios)
const CARPETA_ARCHIVOS = __DIR__ . '/almacenamiento';
