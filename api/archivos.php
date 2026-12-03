<?php
// Carga archivos auxiliares: uno para enviar respuestas ordenadas y otro para conectarse a la base de datos
require __DIR__ . '/helpers.php';
require __DIR__ . '/db.php';

// Inicia o recupera la sesión del usuario para saber quién está haciendo la petición
session_start();

// VERIFICACIÓN DE SEGURIDAD
// Revisa si el usuario ya inició sesión; si no, detiene todo y le avisa que no tiene permiso
if (!isset($_SESSION['usuario_id'])) {
    responder(['error' => 'No has iniciado sesión'], 401);
}

// Guarda el número identificador (ID) del usuario que está conectado actualmente
$usuarioId = (int) $_SESSION['usuario_id'];

// FUNCIÓN PARA REVISAR QUE LOS DATOS DEL ARCHIVO SEAN CORRECTOS
function validarArchivo(array $d): array
{
    // Limpia espacios extra y prepara cada dato recibido; si falta alguno, le pone un valor por defecto
    $nombre          = trim($d['nombre'] ?? '');
    $tipo            = trim($d['tipo'] ?? '');
    $carpetaId       = isset($d['carpeta_id']) && $d['carpeta_id'] !== '' ? (int) $d['carpeta_id'] : null;
    $mime            = isset($d['mime']) && trim((string) $d['mime']) !== '' ? trim((string) $d['mime']) : null;
    $tamano          = isset($d['tamano']) ? (int) $d['tamano'] : 0;
    $nombreGuardado  = isset($d['nombre_guardado']) && trim((string) $d['nombre_guardado']) !== '' ? trim((string) $d['nombre_guardado']) : null;
    $destacado       = !empty($d['destacado']) ? 1 : 0; // Convierte a 1 (sí) o 0 (no)
    $compartido      = !empty($d['compartido']) ? 1 : 0; // Convierte a 1 (sí) o 0 (no)

    // Lista única de tipos de archivo permitidos en el sistema
    $tipos = ['carpeta', 'documento', 'imagen', 'audio', 'video', 'datos', 'comprimido', 'web', 'ejecutable', 'sistema', 'otro'];

    // Revisa que el nombre no esté vacío, no sea demasiado largo y no tenga diagonales (/ o \)
    if ($nombre === '' || mb_strlen($nombre) > 255 || strpbrk($nombre, '/\\') !== false) {
        responder(['error' => 'El nombre debe tener entre 1 y 255 caracteres y no puede llevar / ni \\'], 422);
    }
    // Revisa que el tipo elegido esté dentro de la lista permitida
    if (!in_array($tipo, $tipos, true)) {
        responder(['error' => 'Tipo de archivo no válido'], 422);
    }
    // Evita que se guarden tamaños negativos
    if ($tamano < 0) {
        responder(['error' => 'El tamaño no puede ser negativo'], 422);
    }
    // Revisa que los textos técnicos no pasen el límite de letras permitido
    if ($mime !== null && mb_strlen($mime) > 100) {
        responder(['error' => 'El tipo MIME no puede superar 100 caracteres'], 422);
    }
    if ($nombreGuardado !== null && mb_strlen($nombreGuardado) > 50) {
        responder(['error' => 'El nombre guardado no puede superar 50 caracteres'], 422);
    }

    // Si lo que se va a crear es una carpeta, borra el peso y datos exclusivos de archivos
    if ($tipo === 'carpeta') {
        $mime = null;
        $tamano = 0;
        $nombreGuardado = null;
    }

    // Devuelve todos los datos ya limpios, revisados y listos para guardarse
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

// ATENCIÓN DE PETICIONES A LA BASE DE DATOS
try {
    // Abre la conexión con la base de datos
    $pdo = conectar();
    // Revisa qué tipo de acción quiere hacer la página (leer, crear, editar o borrar)
    $method = $_SERVER['REQUEST_METHOD'];
    // Si viene un ID de archivo en la dirección web, lo guarda como número
    $id = isset($_GET['id']) ? (int) $_GET['id'] : null;

    // Lista de datos que siempre vamos a pedir de cada archivo para enviarlos a la pantalla
    $columnasSelect = "id, carpeta_id, nombre, tipo, tamano, destacado, compartido, en_papelera,
                       'Tú' AS propietario, DATE(creado) AS fecha";

    switch ($method) {
        // CASO 1: CONSULTAR / LEER ARCHIVOS (GET)
        case 'GET':
            // Si pidieron un archivo en específico por su ID, lo busca y lo devuelve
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

            // Si no pidieron uno en especial, busca todos los archivos del usuario (filtrando por nombre si escribió algo)
            $buscar = trim($_GET['buscar'] ?? '');
            $stmt = $pdo->prepare(
                "SELECT $columnasSelect FROM archivos
                 WHERE usuario_id = :usuario AND nombre LIKE :buscar
                 ORDER BY tipo = 'carpeta' DESC, id ASC" // Pone las carpetas primero
            );
            $stmt->execute(['usuario' => $usuarioId, 'buscar' => "%$buscar%"]);

            // Envía la lista completa encontrada hacia la página
            responder($stmt->fetchAll());
            break;

        // CASO 2: CREAR UN NUEVO ARCHIVO O CARPETA (POST)
        case 'POST':
            // Lee los datos enviados desde el formulario y los valida
            $datos = validarArchivo(leerJson());

            // Si el usuario eligió meterlo dentro de una carpeta, verifica que esa carpeta exista y sea suya
            if ($datos['carpeta_id'] !== null) {
                $stmtCarpeta = $pdo->prepare(
                    "SELECT id FROM archivos WHERE id = :cid AND usuario_id = :uid AND tipo = 'carpeta' LIMIT 1"
                );
                $stmtCarpeta->execute([
                    'cid' => $datos['carpeta_id'],
                    'uid' => $usuarioId,
                ]);
                if (!$stmtCarpeta->fetch()) {
                    responder(['error' => 'La carpeta seleccionada no es válida'], 422);
                }
            }

            // Guarda el nuevo registro en la tabla de archivos de la base de datos
            $stmt = $pdo->prepare(
                'INSERT INTO archivos (
                    usuario_id, carpeta_id, nombre, tipo, mime, tamano, nombre_guardado, destacado, compartido
                ) VALUES (
                    :usuario_id, :carpeta_id, :nombre, :tipo, :mime, :tamano, :nombre_guardado, :destacado, :compartido
                )'
            );

            $stmt->execute([
                'usuario_id'      => $usuarioId,
                'carpeta_id'      => $datos['carpeta_id'],
                'nombre'          => $datos['nombre'],
                'tipo'            => $datos['tipo'],
                'mime'            => $datos['mime'],
                'tamano'          => $datos['tamano'],
                'nombre_guardado' => $datos['nombre_guardado'],
                'destacado'       => $datos['destacado'],
                'compartido'      => $datos['compartido'],
            ]);

            // Busca el archivo recién creado para devolverlo completo y confirmarle a la pantalla que se guardó
            $nuevoId = (int) $pdo->lastInsertId();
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
            $nombre = $datos['nombre'];
            $tipo = $datos['tipo'];

            // Revisa que el archivo exista y pertenezca al usuario conectado
            $existe = $pdo->prepare('SELECT id FROM archivos WHERE id = :id AND usuario_id = :usuario');
            $existe->execute(['id' => $id, 'usuario' => $usuarioId]);
            if (!$existe->fetch()) {
                responder(['error' => 'No se encontró el archivo'], 404);
            }

            // Actualiza el nombre y tipo en la base de datos
            $stmt = $pdo->prepare(
                'UPDATE archivos SET nombre = :nombre, tipo = :tipo WHERE id = :id AND usuario_id = :usuario'
            );
            $stmt->execute(['nombre' => $nombre, 'tipo' => $tipo, 'id' => $id, 'usuario' => $usuarioId]);

            // Devuelve el archivo ya actualizado
            $stmt = $pdo->prepare("SELECT $columnasSelect FROM archivos WHERE id = :id");
            $stmt->execute(['id' => $id]);
            responder($stmt->fetch());
            break;

        // CASO 4: CAMBIOS RÁPIDOS DE ESTADO (PATCH)
        case 'PATCH':
            if ($id === null) {
                responder(['error' => 'Falta el id'], 400);
            }

            $datos = leerJson();
            $campos = [];
            $params = ['id' => $id, 'usuario' => $usuarioId];

            // Prepara solo los cambios que se hayan pedido (destacar, mover a papelera o compartir)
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

            // Si no enviaron ningún cambio válido, avisa del error
            if (empty($campos)) {
                responder(['error' => 'No hay campos válidos para actualizar'], 400);
            }

            // Aplica los cambios en la base de datos
            $sqlUpdate = 'UPDATE archivos SET ' . implode(', ', $campos) . ' WHERE id = :id AND usuario_id = :usuario';
            $stmt = $pdo->prepare($sqlUpdate);
            $stmt->execute($params);

            // Busca y devuelve el archivo actualizado para refrescar la pantalla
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
            if ($id === null) {
                responder(['error' => 'Falta el id'], 400);
            }

            // Borra el registro de la base de datos si pertenece al usuario
            $stmt = $pdo->prepare('DELETE FROM archivos WHERE id = :id AND usuario_id = :usuario');
            $stmt->execute(['id' => $id, 'usuario' => $usuarioId]);

            // Si no se borró nada, significa que el archivo no existía o no era suyo
            if ($stmt->rowCount() === 0) {
                responder(['error' => 'No se encontró el archivo'], 404);
            }
            // Responde que todo salió bien sin necesidad de enviar más texto
            http_response_code(204);
            exit;

        // Si intentan hacer una operación desconocida, avisa que no está permitida
        default:
            responder(['error' => 'Método no permitido'], 405);
    }

} catch (PDOException $ex) {
    // Si ocurre cualquier falla interna con la base de datos, envía un aviso general sin exponer detalles técnicos
    responder(['error' => 'Ocurrió un error en la base de datos'], 500);
}