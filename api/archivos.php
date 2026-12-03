<?php
// Carga archivos auxiliares: uno para enviar respuestas ordenadas y otro para conectarse a la base de datos
require __DIR__ . '/helpers.php';
require __DIR__ . '/db.php';

// Inicia o recupera la sesión del usuario para saber quién está haciendo la petición
requiereSesion();

// VERIFICACIÓN DE SEGURIDAD
// Revisa si el usuario ya inició sesión; si no, detiene todo y le avisa que no tiene permiso
if (!isset($_SESSION['usuario_id'])) {
    responder(['error' => 'No has iniciado sesión'], 401);
}

// Guarda el número identificador (ID) del usuario que está conectado actualmente
$usuarioId = (int) $_SESSION['usuario_id'];

// subida de archivos reales: el mismo limite que TAMANO_MAXIMO en js/archivos.js
const TAMANO_MAXIMO = 10 * 1024 * 1024;


// FUNCIÓN PARA REVISAR QUE LOS DATOS DEL ARCHIVO SEAN CORRECTOS
function validarArchivo(array $d): array
{
    $nombre         = trim($d['nombre'] ?? '');
    $tipo           = trim($d['tipo'] ?? '');
    $carpetaId      = isset($d['carpeta_id']) && $d['carpeta_id'] !== '' ? (int) $d['carpeta_id'] : null;
    $mime           = isset($d['mime']) && trim((string) $d['mime']) !== '' ? trim((string) $d['mime']) : null;
    $tamano         = isset($d['tamano']) ? (int) $d['tamano'] : 0;
    $nombreGuardado = isset($d['nombre_guardado']) && trim((string) $d['nombre_guardado']) !== '' ? trim((string) $d['nombre_guardado']) : null;
    $destacado      = !empty($d['destacado']) ? 1 : 0;
    $compartido     = !empty($d['compartido']) ? 1 : 0;

    $tipos = ['carpeta', 'documento', 'imagen', 'audio', 'video', 'datos', 'comprimido', 'web', 'ejecutable', 'sistema', 'otro'];

    if ($nombre === '' || mb_strlen($nombre) > 255 || strpbrk($nombre, '/\\') !== false) {
        responder(['error' => 'El nombre debe tener entre 1 y 255 caracteres y no puede llevar / ni \\'], 422);
    }
    if (!in_array($tipo, $tipos, true)) {
        responder(['error' => 'Tipo de archivo no válido'], 422);
    }
    if ($tamano < 0) {
        responder(['error' => 'El tamaño no puede ser negativo'], 422);
    }
    if ($mime !== null && mb_strlen($mime) > 100) {
        responder(['error' => 'El tipo MIME no puede superar 100 caracteres'], 422);
    }
    if ($nombreGuardado !== null && mb_strlen($nombreGuardado) > 100) {
        responder(['error' => 'El nombre guardado no puede superar 100 caracteres'], 422);
    }

    if ($tipo === 'carpeta') {
        $mime = null;
        $tamano = 0;
        $nombreGuardado = null;
    }

    return [
        'carpeta_id'      => $carpetaId,
        'nombre'          => $nombre,
        'tipo'            => $tipo,
        'mime'            => $mime,
        'tamano'          => $tamano,
        'nombre_guardado' => $nombreGuardado,
        'destacado'       => $destacado,
        'compartido'      => $compartido,
    ];
}

// tipo del sistema a partir del tipo real del archivo
function tipoDesdeMime(string $mime, string $ext): string
{
    if (str_starts_with($mime, 'image/')) return 'imagen';
    if (str_starts_with($mime, 'audio/')) return 'audio';
    if (str_starts_with($mime, 'video/')) return 'video';
    if (in_array($ext, ['zip', 'rar', '7z', 'gz', 'tar'], true)) return 'comprimido';
    if (in_array($ext, ['csv', 'xls', 'xlsx', 'ods', 'json', 'sql'], true)) return 'datos';
    if (in_array($ext, ['html', 'htm', 'css'], true)) return 'web';
    if ($mime === 'application/pdf' || str_starts_with($mime, 'text/')
        || in_array($ext, ['doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'ppt', 'pptx'], true)) return 'documento';
    return 'otro';
}

// revisa el archivo subido, lo guarda con un nombre al azar y devuelve
// los mismos datos que manda el formulario de carpeta (para reusar validarArchivo y el SP)
function recibirArchivo(array $f, $carpetaId, ?string &$ruta): array
{
    if ($f['error'] === UPLOAD_ERR_INI_SIZE || $f['error'] === UPLOAD_ERR_FORM_SIZE || $f['size'] > TAMANO_MAXIMO) {
        responder(['error' => 'El archivo pesa más de 10 MB.'], 422);
    }
    if ($f['error'] === UPLOAD_ERR_PARTIAL) {
        responder(['error' => 'La subida se interrumpió. Inténtalo de nuevo.'], 422);
    }
    if ($f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
        responder(['error' => 'No llegó ningún archivo.'], 422);
    }

    $nombre = basename($f['name']);
    $ext = strtolower(pathinfo($nombre, PATHINFO_EXTENSION));
    if ($nombre === '' || mb_strlen($nombre) > 255) {
        responder(['error' => 'El nombre del archivo debe tener entre 1 y 255 caracteres.'], 422);
    }

    // nada que el servidor pueda ejecutar
    $prohibidas = ['php', 'phtml', 'phar', 'php3', 'php4', 'php5', 'phps', 'htaccess', 'cgi', 'pl', 'sh', 'exe', 'bat'];
    if (in_array($ext, $prohibidas, true) || str_starts_with($nombre, '.')) {
        responder(['error' => "Por seguridad no se permiten archivos .$ext."], 422);
    }

    // el tipo real lo dice el contenido, no el nombre ni el navegador
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']) ?: 'application/octet-stream';

    // nombre al azar en el disco: no se repite ni se adivina
    $guardado = bin2hex(random_bytes(16)) . ($ext !== '' ? ".$ext" : '');
    $ruta = CARPETA_ARCHIVOS . '/' . $guardado;
    if (!move_uploaded_file($f['tmp_name'], $ruta)) {
        $ruta = null;
        responder(['error' => 'No se pudo guardar el archivo. Inténtalo más tarde.'], 500);
    }

    return [
        'nombre'          => $nombre,
        'tipo'            => tipoDesdeMime($mime, $ext),
        'mime'            => mb_substr($mime, 0, 100),
        'tamano'          => (int) $f['size'],
        'nombre_guardado' => $guardado,
        'carpeta_id'      => $carpetaId,
    ];
}

// ATENCIÓN DE PETICIONES A LA BASE DE DATOS
try {
    // Abre la conexión con la base de datos
    $pdo = conectar();
    // Revisa qué tipo de acción quiere hacer la página (leer, crear, editar o borrar)
    $method = $_SERVER['REQUEST_METHOD'];
    // Si viene un ID de archivo en la dirección web, lo guarda como número
    $id = isset($_GET['id']) ? (int) $_GET['id'] : null;

    // Lista de datos que siempre vamos a pedir de cada archivo para enviarlos a la pantalla
    $columnasSelect = "id, carpeta_id, nombre, tipo, mime, tamano, destacado, compartido, en_papelera,
                       'Tú' AS propietario, DATE(creado) AS fecha";

    switch ($method) {
        // CASO 1: CONSULTAR / LEER ARCHIVOS (GET)
        case 'GET':
            // Historial generado automáticamente por los Triggers en bitacora_auditoria
            if (isset($_GET['bitacora'])) {
                $stmt = $pdo->prepare(
                    'SELECT id, tabla_afectada, accion, registro_id, descripcion, fecha_evento
                     FROM bitacora_auditoria
                     WHERE usuario_id = :usuario
                     ORDER BY fecha_evento DESC
                     LIMIT 25'
                );
                $stmt->execute(['usuario' => $usuarioId]);
                responder($stmt->fetchAll());
            }

            // Vista 2: Archivos que otros usuarios compartieron conmigo
            if (($_GET['vista'] ?? '') === 'compartidos') {
                $stmt = $pdo->prepare(
                    "SELECT archivo_id AS id, NULL AS carpeta_id, archivo_nombre AS nombre,
                            archivo_tipo AS tipo, mime, tamano, 0 AS destacado, 1 AS compartido,
                            0 AS en_papelera, propietario_nombre AS propietario,
                            permiso, DATE(fecha_compartido) AS fecha
                     FROM vw_archivos_compartidos_detalle
                     WHERE usuario_destino_id = :usuario
                     ORDER BY fecha_compartido DESC"
                );
                $stmt->execute(['usuario' => $usuarioId]);
                responder($stmt->fetchAll());
            }

            if ($id !== null) {
                $stmt = $pdo->prepare(
                    "SELECT $columnasSelect FROM archivos WHERE id = :id AND usuario_id = :usuario"
                );
                $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);
                $archivo = $stmt->fetch();
                if (!$archivo) {
                    responder(['error' => 'No se encontró el archivo'], 404);
                }
                responder($archivo);
            }

            $buscar = trim($_GET['buscar'] ?? '');
            $stmt = $pdo->prepare(
                "SELECT $columnasSelect FROM archivos
                 WHERE usuario_id = :usuario AND nombre LIKE :buscar
                 ORDER BY tipo = 'carpeta' DESC, id ASC"
            );
            $stmt->execute(['usuario' => $usuarioId, 'buscar' => "%$buscar%"]);
            responder($stmt->fetchAll());
            break;

        // CASO 2: CREAR UN NUEVO ARCHIVO O CARPETA (POST)
        case 'POST':
            // si la peticion supera post_max_size, PHP la vacia completa
            if (empty($_FILES) && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0
                && str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'multipart/')) {
                responder(['error' => 'El archivo es demasiado grande para el servidor.'], 413);
            }

            // archivo real (FormData) o carpeta / compartir (JSON)
            $rutaSubida = null;
            $json = isset($_FILES['archivo'])
                ? recibirArchivo($_FILES['archivo'], $_POST['carpeta_id'] ?? null, $rutaSubida)
                : leerJson();

            // SP 2: Compartir archivo por correo con otro usuario
            if (($_GET['accion'] ?? '') === 'compartir') {
                $archivoId     = (int) ($json['archivo_id'] ?? 0);
                $correoDestino = trim((string) ($json['correo_destino'] ?? ''));
                $permiso       = ($json['permiso'] ?? 'lectura') === 'edicion' ? 'edicion' : 'lectura';

                if ($archivoId <= 0 || !filter_var($correoDestino, FILTER_VALIDATE_EMAIL)) {
                    responder(['error' => 'Selecciona un archivo y un correo válido.'], 422);
                }

                // Verificar que el archivo pertenezca al usuario actual
                $dueno = $pdo->prepare('SELECT id FROM archivos WHERE id = :id AND usuario_id = :uid');
                $dueno->execute(['id' => $archivoId, 'uid' => $usuarioId]);
                if (!$dueno->fetch()) {
                    responder(['error' => 'No tienes permiso para compartir este archivo.'], 403);
                }

                $stmt = $pdo->prepare('CALL sp_compartir_archivo(:aid, :pid, :correo, :permiso)');
                $stmt->execute([
                    'aid'     => $archivoId,
                    'pid'     => $usuarioId,
                    'correo'  => $correoDestino,
                    'permiso' => $permiso,
                ]);
                $stmt->closeCursor();

                responder(['ok' => true, 'mensaje' => "Archivo compartido con $correoDestino."]);
            }
            
            // SP 1: Subir archivo validando límite de almacenamiento del plan (dispara Trigger INSERT)
            $datos = validarArchivo($json);

            if ($datos['carpeta_id'] !== null) {
                $stmtCarpeta = $pdo->prepare(
                    "SELECT id FROM archivos WHERE id = :cid AND usuario_id = :uid AND tipo = 'carpeta' LIMIT 1"
                );
                $stmtCarpeta->execute(['cid' => $datos['carpeta_id'], 'uid' => $usuarioId]);
                if (!$stmtCarpeta->fetch()) {
                    if ($rutaSubida) unlink($rutaSubida);
                    responder(['error' => 'La carpeta seleccionada no es válida'], 422);
                }
            }

            $stmt = $pdo->prepare(
                'CALL sp_subir_archivo(:uid, :cid, :nombre, :tipo, :mime, :tamano, :guardado, @nuevo_id)'
            );
            try {
                $stmt->execute([
                    'uid'      => $usuarioId,
                    'cid'      => $datos['carpeta_id'],
                    'nombre'   => $datos['nombre'],
                    'tipo'     => $datos['tipo'],
                    'mime'     => $datos['mime'],
                    'tamano'   => $datos['tamano'],
                    'guardado' => $datos['nombre_guardado'],
                ]);
            } catch (PDOException $e) {
                // cuota llena u otro error: el archivo no se queda huerfano en el disco
                if ($rutaSubida) unlink($rutaSubida);
                throw $e;
            }
            $stmt->closeCursor();

            $nuevoId = (int) $pdo->query('SELECT @nuevo_id')->fetchColumn();

            // Si venía marcado como destacado o compartido desde el modal, aplicarlo
            if ($datos['destacado'] || $datos['compartido']) {
                $pdo->prepare('UPDATE archivos SET destacado = :d, compartido = :c WHERE id = :id')
                    ->execute(['d' => $datos['destacado'], 'c' => $datos['compartido'], 'id' => $nuevoId]);
            }

            $stmt = $pdo->prepare("SELECT $columnasSelect FROM archivos WHERE id = :id");
            $stmt->execute(['id' => $nuevoId]);
            responder($stmt->fetch(), 201);
            break;

        // CASO 3: EDITAR NOMBRE Y TIPO DE UN ARCHIVO (PUT)
        case 'PUT':
            if ($id === null) {
                responder(['error' => 'Falta el id'], 400);
            }
            $datos = validarArchivo(leerJson());


            $existe = $pdo->prepare('SELECT tipo FROM archivos WHERE id = :id AND usuario_id = :usuario');
            $existe->execute(['id' => $id, 'usuario' => $usuarioId]);
            $tipoActual = $existe->fetchColumn();
            if ($tipoActual === false) {
                responder(['error' => 'No se encontró el archivo'], 404);
            }

            // una carpeta sigue siendo carpeta y un archivo sigue siendo archivo
            if (($tipoActual === 'carpeta') !== ($datos['tipo'] === 'carpeta')) {
                responder(['error' => 'No se puede convertir una carpeta en archivo ni un archivo en carpeta.', 'campo' => 'tipo'], 422);
            }

            // Dispara trg_archivos_after_update si cambia el nombre
            $stmt = $pdo->prepare(
                'UPDATE archivos SET nombre = :nombre, tipo = :tipo WHERE id = :id AND usuario_id = :usuario'
            );
            $stmt->execute([
                'nombre'  => $datos['nombre'],
                'tipo'    => $datos['tipo'],
                'id'      => $id,
                'usuario' => $usuarioId,
            ]);

            $stmt = $pdo->prepare("SELECT $columnasSelect FROM archivos WHERE id = :id");
            $stmt->execute(['id' => $id]);
            responder($stmt->fetch());
            break;

        // CASO 4: CAMBIOS RÁPIDOS DE ESTADO (PATCH)
        case 'PATCH':
           if ($id === null) {
                responder(['error' => 'Falta el id'], 400);
            }

            $datos  = leerJson();
            $campos = [];
            $params = ['id' => $id, 'usuario' => $usuarioId];

            if (array_key_exists('destacado', $datos)) {
                $campos[] = 'destacado = :destacado';
                $params['destacado'] = (int) (bool) $datos['destacado'];
            }
            if (array_key_exists('en_papelera', $datos)) {
                $campos[] = 'en_papelera = :en_papelera';
                $params['en_papelera'] = (int) (bool) $datos['en_papelera'];
            }
            if (array_key_exists('compartido', $datos)) {
                $campos[] = 'compartido = :compartido';
                $params['compartido'] = (int) (bool) $datos['compartido'];
            }
            // guardar en otra carpeta (null = Mi unidad)
            if (array_key_exists('carpeta_id', $datos)) {
                $destino = ($datos['carpeta_id'] === null || $datos['carpeta_id'] === '') ? null : (int) $datos['carpeta_id'];

                if ($destino !== null) {
                    if ($destino === $id) {
                        responder(['error' => 'Una carpeta no se puede guardar dentro de sí misma.'], 422);
                    }
                    $buscar = $pdo->prepare(
                        "SELECT carpeta_id FROM archivos
                         WHERE id = :cid AND usuario_id = :uid AND tipo = 'carpeta' AND en_papelera = 0"
                    );
                    $buscar->execute(['cid' => $destino, 'uid' => $usuarioId]);
                    $fila = $buscar->fetch();
                    if (!$fila) {
                        responder(['error' => 'La carpeta de destino no existe o está en la papelera.'], 422);
                    }
                    // sube por las carpetas padre: si aparece la que se mueve, seria un ciclo
                    $padre = $fila['carpeta_id'];
                    while ($padre !== null) {
                        if ((int) $padre === $id) {
                            responder(['error' => 'No puedes guardar una carpeta dentro de una de sus subcarpetas.'], 422);
                        }
                        $buscar = $pdo->prepare('SELECT carpeta_id FROM archivos WHERE id = :cid');
                        $buscar->execute(['cid' => $padre]);
                        $padre = $buscar->fetchColumn();
                        $padre = ($padre === false) ? null : $padre;
                    }
                }

                $campos[] = 'carpeta_id = :carpeta_id';
                $params['carpeta_id'] = $destino;
            }

            if (empty($campos)) {
                responder(['error' => 'No hay campos válidos para actualizar'], 400);
            }

            // Dispara trg_archivos_after_update cuando en_papelera cambia entre 0 y 1
            $sqlUpdate = 'UPDATE archivos SET ' . implode(', ', $campos) . ' WHERE id = :id AND usuario_id = :usuario';
            $stmt = $pdo->prepare($sqlUpdate);
            $stmt->execute($params);

            $stmt = $pdo->prepare("SELECT $columnasSelect FROM archivos WHERE id = :id AND usuario_id = :usuario");
            $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);
            $archivo = $stmt->fetch();
            if (!$archivo) {
                responder(['error' => 'No se encontró el archivo'], 404);
            }
            responder($archivo);
            break;

        // CASO 5: ELIMINAR DEFINITIVAMENTE UN ARCHIVO (DELETE)
        case 'DELETE':
            // Vaciar toda la papelera del usuario (dispara trg_archivos_after_delete por cada elemento)
            if (($_GET['accion'] ?? '') === 'vaciar_papelera') {
                // los archivos reales que hay que borrar del disco al final
                $enDisco = $pdo->prepare(
                    'SELECT nombre_guardado FROM archivos
                     WHERE usuario_id = :usuario AND en_papelera = 1 AND nombre_guardado IS NOT NULL'
                );
                $enDisco->execute(['usuario' => $usuarioId]);
                $nombresDisco = $enDisco->fetchAll(PDO::FETCH_COLUMN);

                $stmt = $pdo->prepare(
                    'DELETE FROM archivos
                     WHERE usuario_id = :usuario AND en_papelera = 1
                     ORDER BY carpeta_id IS NULL ASC'
                );

                // Se ejecuta en ciclo por si hay subcarpetas anidadas (ON DELETE RESTRICT)
                $eliminados = 0;
                do {
                    $stmt->execute(['usuario' => $usuarioId]);
                    $borradosAhora = $stmt->rowCount();
                    $eliminados += $borradosAhora;
                } while ($borradosAhora > 0);

                foreach ($nombresDisco as $guardado) {
                    @unlink(CARPETA_ARCHIVOS . '/' . basename($guardado));
                }

                responder([
                    'ok' => true,
                    'eliminados' => $eliminados,
                    'mensaje' => 'La papelera se vació correctamente.'
                ]);
            }

            if ($id === null) {
                responder(['error' => 'Falta el id'], 400);
            }

            // Dispara trg_compartidos_after_delete y cambia compartido = FALSE automáticamente
            if (($_GET['accion'] ?? '') === 'dejar_compartir') {
                $stmt = $pdo->prepare(
                    'DELETE FROM archivos_compartidos WHERE archivo_id = :id AND propietario_id = :usuario'
                );
                $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);

                if ($stmt->rowCount() === 0) {
                    responder(['error' => 'Este archivo no está compartido o no eres el propietario.'], 404);
                }
                responder(['ok' => true, 'mensaje' => 'Se dejó de compartir el archivo.']);
            }

            // una carpeta con cosas dentro no se borra (la base lo impide con RESTRICT)
            $hijos = $pdo->prepare('SELECT COUNT(*) FROM archivos WHERE carpeta_id = :id');
            $hijos->execute(['id' => $id]);
            $cuantos = (int) $hijos->fetchColumn();
            if ($cuantos > 0) {
                responder(['error' => "La carpeta tiene $cuantos " . ($cuantos === 1 ? 'elemento' : 'elementos') . ' dentro. Vacíala o usa "Vaciar papelera".'], 409);
            }

            // nombre en disco antes de borrar la fila
            $enDisco = $pdo->prepare('SELECT nombre_guardado FROM archivos WHERE id = :id AND usuario_id = :usuario');
            $enDisco->execute(['id' => $id, 'usuario' => $usuarioId]);
            $guardado = $enDisco->fetchColumn();

            // Dispara trg_archivos_after_delete
            $stmt = $pdo->prepare('DELETE FROM archivos WHERE id = :id AND usuario_id = :usuario');
            $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);

            if ($stmt->rowCount() === 0) {
                responder(['error' => 'No se encontró el archivo'], 404);
            }
            if ($guardado) {
                @unlink(CARPETA_ARCHIVOS . '/' . basename($guardado));
            }
            http_response_code(204);
            exit;

        default:
            responder(['error' => 'Método no permitido'], 405);
    }

} catch (PDOException $ex) {
    // Captura los mensajes personalizados de SIGNAL SQLSTATE '45000' (ej. cuota llena o correo inexistente)
    if ($ex->getCode() === '45000') {
        responder(['error' => $ex->errorInfo[2] ?? 'Operación rechazada por regla de negocio.'], 422);
    }
    responder(['error' => 'Ocurrió un error en la base de datos'], 500);
}