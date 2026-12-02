<?php
// Solicitudes de soporte (soporte.html). Se guardan en api/data/tickets/ (protegida con .htaccess).

require __DIR__ . '/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    responder(['error' => 'Método no permitido'], 405);
}

$categorias = ['recuperacion', 'almacenamiento', 'sincronizacion', 'cuenta'];
$categoria   = trim($_POST['categoria'] ?? '');
$correo      = trim($_POST['correo'] ?? '');
$asunto      = trim($_POST['asunto'] ?? '');
$descripcion = trim($_POST['descripcion'] ?? '');

if (!in_array($categoria, $categorias, true)) {
    responder(['error' => 'Elige la categoría de tu problema.', 'campo' => 'categoria'], 422);
}
if (!filter_var($correo, FILTER_VALIDATE_EMAIL)) {
    responder(['error' => 'Escribe un correo válido, por ejemplo nombre@correo.com.', 'campo' => 'correo'], 422);
}
if (mb_strlen($asunto) < 3 || mb_strlen($asunto) > 120) {
    responder(['error' => 'El asunto debe tener entre 3 y 120 caracteres.', 'campo' => 'asunto'], 422);
}
if (mb_strlen($descripcion) < 10 || mb_strlen($descripcion) > 2000) {
    responder(['error' => 'Describe el problema con al menos 10 caracteres.', 'campo' => 'descripcion'], 422);
}

$carpeta = __DIR__ . '/data/tickets';
$folio = 'TD-' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));

// captura opcional: solo imagenes de hasta 2 MB
$captura = null;
if (isset($_FILES['captura']) && $_FILES['captura']['error'] !== UPLOAD_ERR_NO_FILE) {
    $f = $_FILES['captura'];
    if ($f['error'] !== UPLOAD_ERR_OK || $f['size'] > 2 * 1024 * 1024) {
        responder(['error' => 'La captura debe pesar 2 MB o menos.', 'campo' => 'captura'], 422);
    }
    $tipos = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp', 'image/gif' => 'gif'];
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);
    if (!isset($tipos[$mime])) {
        responder(['error' => 'La captura debe ser una imagen PNG, JPG, WebP o GIF.', 'campo' => 'captura'], 422);
    }
    $captura = $folio . '.' . $tipos[$mime];
    if (!move_uploaded_file($f['tmp_name'], "$carpeta/$captura")) {
        responder(['error' => 'No se pudo guardar la captura. Intenta sin ella.'], 500);
    }
}

$ticket = [
    'folio' => $folio,
    'fecha' => date('c'),
    'categoria' => $categoria,
    'correo' => $correo,
    'asunto' => $asunto,
    'descripcion' => $descripcion,
    'captura' => $captura,
];

// una linea json por solicitud
if (file_put_contents("$carpeta/tickets.jsonl", json_encode($ticket, JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND | LOCK_EX) === false) {
    responder(['error' => 'No pudimos guardar tu solicitud. Intenta de nuevo en unos minutos.'], 500);
}

responder(['folio' => $folio, 'mensaje' => "Recibimos tu solicitud. Tu folio es $folio."], 201);
