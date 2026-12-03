<?php
// descarga (o muestra) un archivo subido; solo si es tuyo o te lo compartieron

require __DIR__ . '/helpers.php';
require __DIR__ . '/db.php';
requiereSesion();

$usuarioId = (int) $_SESSION['usuario_id'];

$id = (int) ($_GET['id'] ?? 0);
if ($id <= 0) {
    responder(['error' => 'Falta el archivo.'], 400);
}

try {
    $pdo = conectar();

    // :yo y :yo2 valen lo mismo: con consultas preparadas reales no se repite un marcador
    $stmt = $pdo->prepare(
        'SELECT a.nombre, a.tipo, a.mime, a.nombre_guardado
         FROM archivos a
         WHERE a.id = :id
           AND (a.usuario_id = :yo
                OR EXISTS (SELECT 1 FROM archivos_compartidos c
                           WHERE c.archivo_id = a.id AND c.usuario_destino_id = :yo2))'
    );
    $stmt->execute(['id' => $id, 'yo' => $usuarioId, 'yo2' => $usuarioId]);
    $archivo = $stmt->fetch();
} catch (PDOException $e) {
    responder(['error' => 'Ocurrió un error en la base de datos.'], 500);
}

// misma respuesta si no existe o es de otro: no se revela que existe
if (!$archivo) {
    responder(['error' => 'No encontramos ese archivo.'], 404);
}
if ($archivo['tipo'] === 'carpeta' || empty($archivo['nombre_guardado'])) {
    responder(['error' => 'Las carpetas no se pueden descargar.'], 400);
}

// basename: el nombre del disco nunca sale de la carpeta
$ruta = CARPETA_ARCHIVOS . '/' . basename($archivo['nombre_guardado']);
if (!is_file($ruta)) {
    responder(['error' => 'Este archivo ya no está disponible.'], 404);
}

// ?ver=1 abre en el navegador, pero solo imagenes y pdf (un html subido nunca se ejecuta)
$mime = $archivo['mime'] ?: 'application/octet-stream';
$verEnNavegador = isset($_GET['ver']) && preg_match('#^(image/|application/pdf$)#', $mime);

// nombre original; filename* conserva acentos y ñ
$nombreSeguro = str_replace(['"', "\r", "\n", '\\'], '', $archivo['nombre']);

header('Content-Type: ' . $mime);
header('Content-Length: ' . filesize($ruta));
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, no-store');
header('Content-Disposition: ' . ($verEnNavegador ? 'inline' : 'attachment')
    . '; filename="' . $nombreSeguro . '"; filename*=UTF-8\'\'' . rawurlencode($archivo['nombre']));

// HEAD (lo usa el boton para revisar antes) no manda el archivo
if ($_SERVER['REQUEST_METHOD'] === 'HEAD') {
    exit;
}
readfile($ruta);
exit;
