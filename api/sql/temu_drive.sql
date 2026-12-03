CREATE DATABASE IF NOT EXISTS temu_drive;
USE temu_drive;

-- Ejecutar una sola vez como root en phpMyAdmin / MySQL
DROP USER IF EXISTS 'temu_app'@'localhost';
CREATE USER 'temu_app'@'localhost' IDENTIFIED BY 'TemuApp_Segura2026!';

-- Solo operaciones DML y ejecución de procedimientos (sin DDL)
GRANT SELECT, INSERT, UPDATE, DELETE ON temu_drive.* TO 'temu_app'@'localhost';
GRANT EXECUTE ON temu_drive.* TO 'temu_app'@'localhost';
FLUSH PRIVILEGES;

-- Limpieza ordenada
DROP TABLE IF EXISTS bitacora_auditoria;
DROP TABLE IF EXISTS pagos;
DROP TABLE IF EXISTS archivos_compartidos;
DROP TABLE IF EXISTS archivos;
DROP TABLE IF EXISTS usuarios;
DROP TABLE IF EXISTS planes;

-- 1. TABLA: planes
CREATE TABLE planes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    clave VARCHAR(20) NOT NULL UNIQUE,
    nombre VARCHAR(50) NOT NULL,
    precio_mensual DECIMAL(8,2) NOT NULL DEFAULT 0.00,
    limite_gb INT NOT NULL DEFAULT 5,
    descripcion VARCHAR(255) NOT NULL DEFAULT 'Plan de almacenamiento en la nube',
    caracteristicas TEXT NOT NULL,
    destacado BOOLEAN NOT NULL DEFAULT FALSE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    orden INT NOT NULL DEFAULT 1,

    CONSTRAINT chk_planes_precio CHECK (precio_mensual >= 0),
    CONSTRAINT chk_planes_limite CHECK (limite_gb > 0),
    CONSTRAINT chk_planes_booleans CHECK (destacado IN (FALSE, TRUE) AND activo IN (FALSE, TRUE))
) ENGINE=InnoDB;

-- 2. TABLA: usuarios
CREATE TABLE usuarios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre_usuario VARCHAR(50) NOT NULL,
    correo VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL, 
    rol ENUM('usuario', 'admin') NOT NULL DEFAULT 'usuario',
    plan_id INT NOT NULL DEFAULT 1, -- Por defecto inicia en Básico (id=1)
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_usuarios_plan 
        FOREIGN KEY (plan_id) REFERENCES planes(id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT, 
    CONSTRAINT chk_usuarios_activo CHECK (activo IN (FALSE, TRUE))
) ENGINE=InnoDB;

-- 3. TABLA: archivos 
CREATE TABLE archivos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    carpeta_id INT NULL DEFAULT NULL, -- NULL = raíz ("Mi unidad")
    nombre VARCHAR(255) NOT NULL,
    tipo ENUM(
        'carpeta', 'documento', 'imagen', 'audio', 
        'video', 'datos', 'comprimido', 'web', 
        'ejecutable', 'sistema', 'otro') NOT NULL DEFAULT 'otro',
    mime VARCHAR(100) NULL DEFAULT NULL,
    tamano BIGINT NOT NULL DEFAULT 0, -- Tamaño en bytes
    nombre_guardado VARCHAR(100) NULL DEFAULT NULL,
    destacado BOOLEAN NOT NULL DEFAULT FALSE,
    compartido BOOLEAN NOT NULL DEFAULT FALSE,
    en_papelera BOOLEAN NOT NULL DEFAULT FALSE,
    creado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    modificado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_archivos_usuario 
        FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_archivos_carpeta 
        FOREIGN KEY (carpeta_id) REFERENCES archivos(id)
        ON DELETE RESTRICT, -- Protege carpetas que aún contienen archivos
    CONSTRAINT chk_archivos_tamano CHECK (tamano >= 0),
    CONSTRAINT chk_archivos_booleans CHECK (destacado IN (FALSE, TRUE) AND compartido IN (FALSE, TRUE) AND en_papelera IN (FALSE, TRUE)),

    INDEX idx_usuario_papelera (usuario_id, en_papelera),
    INDEX idx_carpeta (carpeta_id)
) ENGINE=InnoDB;

-- 4. TABLA: archivos_compartido
CREATE TABLE archivos_compartidos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    archivo_id INT NOT NULL,
    propietario_id INT NOT NULL,
    usuario_destino_id INT NOT NULL,
    permiso ENUM('lectura', 'edicion') NOT NULL DEFAULT 'lectura',
    fecha_compartido TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_comp_archivo 
        FOREIGN KEY (archivo_id) REFERENCES archivos(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_comp_propietario 
        FOREIGN KEY (propietario_id) REFERENCES usuarios(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_comp_destino 
        FOREIGN KEY (usuario_destino_id) REFERENCES usuarios(id)
        ON DELETE CASCADE,
    -- Evita compartir el mismo archivo dos veces con la misma persona
    CONSTRAINT uq_archivo_destino UNIQUE (archivo_id, usuario_destino_id),
    -- Evita que un usuario se comparta un archivo a sí mismo
    CONSTRAINT chk_no_autocompartir CHECK (propietario_id <> usuario_destino_id)
) ENGINE=InnoDB;

-- 5. TABLA: pagos
CREATE TABLE pagos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    plan_id INT NOT NULL,
    monto DECIMAL(8,2) NOT NULL,
    metodo_pago ENUM('tarjeta', 'transferencia', 'paypal') NOT NULL DEFAULT 'tarjeta',	
    -- Almacena el número de tarjeta o RFC cifrado con AES_ENCRYPT()
    dato_fiscal_cifrado VARBINARY(255) NOT NULL,
    estado ENUM('completado', 'pendiente', 'reembolsado') NOT NULL DEFAULT 'completado',
    fecha_pago TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_pagos_usuario 
        FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_pagos_plan 
        FOREIGN KEY (plan_id) REFERENCES planes(id)
        ON DELETE RESTRICT,
    CONSTRAINT chk_pagos_monto CHECK (monto >= 0)
) ENGINE=InnoDB;

-- 6. TABLA: bitacora_auditoria 
CREATE TABLE bitacora_auditoria (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tabla_afectada VARCHAR(50) NOT NULL,
    accion ENUM('INSERT', 'UPDATE', 'DELETE') NOT NULL,
    registro_id INT NOT NULL,
    usuario_id INT NULL DEFAULT NULL,
    descripcion VARCHAR(255) NOT NULL DEFAULT 'Operación registrada automáticamente',
    fecha_evento TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_bitacora_fecha (fecha_evento)
) ENGINE=InnoDB;

-- Vista 1: Nos muestra el almacenamiento actual del usuario
CREATE OR REPLACE VIEW vw_resumen_almacenamiento AS
SELECT 
    u.id AS usuario_id,
    u.nombre_usuario,
    p.nombre AS plan_nombre,
    p.limite_gb,
    COUNT(a.id) AS total_elementos,
    IFNULL(SUM(a.tamano), 0) AS bytes_usados,
    IFNULL(SUM(a.tamano), 0) / 1024 AS kb_usados,
    IFNULL(SUM(a.tamano), 0) / 1048576 AS mb_usados,
    IFNULL(SUM(a.tamano), 0) / 1073741824 AS gb_usados,
    (IFNULL(SUM(a.tamano), 0) / (p.limite_gb * 1073741824)) * 100 AS porcentaje_uso
FROM usuarios u
INNER JOIN planes p ON u.plan_id = p.id
LEFT JOIN archivos a ON u.id = a.usuario_id
GROUP BY u.id, u.nombre_usuario, p.nombre, p.limite_gb;

-- Vista 2: Nos muestra datos reales para la sección de archivos compartidos. 
CREATE OR REPLACE VIEW vw_archivos_compartidos_detalle AS
SELECT 
    ac.id AS compartido_id,
    ac.archivo_id,
    a.nombre AS archivo_nombre,
    a.tipo AS archivo_tipo,
    a.mime,
    a.tamano,
    a.nombre_guardado,
    ac.permiso,
    ac.fecha_compartido,
    prop.id AS propietario_id,
    prop.nombre_usuario AS propietario_nombre,
    prop.correo AS propietario_correo,
    dest.id AS usuario_destino_id,
    dest.nombre_usuario AS destino_nombre,
    dest.correo AS destino_correo
FROM archivos_compartidos ac
INNER JOIN archivos a   ON ac.archivo_id = a.id
INNER JOIN usuarios prop ON ac.propietario_id = prop.id
INNER JOIN usuarios dest ON ac.usuario_destino_id = dest.id
WHERE a.en_papelera = FALSE;

-- Procedimiento almacenado 1: Calcula la cantidad de espacio y limite de su plan al momento de subir un archivo.
DROP PROCEDURE IF EXISTS sp_subir_archivo;
DELIMITER //
CREATE PROCEDURE sp_subir_archivo(
    IN  p_usuario_id INT,
    IN  p_carpeta_id INT,
    IN  p_nombre VARCHAR(255),
    IN  p_tipo VARCHAR(20),
    IN  p_mime VARCHAR(100),
    IN  p_tamano BIGINT,
    IN  p_nombre_guardado VARCHAR(100),
    OUT p_nuevo_id INT
)
BEGIN
    DECLARE v_bytes_usados BIGINT DEFAULT 0;
    DECLARE v_limite_bytes BIGINT DEFAULT 0;

    -- 1. Obtener el espacio actual del usuario y el límite de su plan en bytes
    SELECT IFNULL(SUM(a.tamano), 0), (p.limite_gb * 1073741824)
    INTO v_bytes_usados, v_limite_bytes
    FROM usuarios u
    INNER JOIN planes p ON u.plan_id = p.id
    LEFT JOIN archivos a ON u.id = a.usuario_id
    WHERE u.id = p_usuario_id
    GROUP BY p.limite_gb;

    -- 2. Validar si el archivo nuevo cabe en su plan
    IF (v_bytes_usados + p_tamano) > v_limite_bytes THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Almacenamiento lleno: el archivo supera el límite de tu plan actual.';
    END IF;

    -- 3. Insertar el archivo y devolver su ID
    INSERT INTO archivos (usuario_id, carpeta_id, nombre, tipo, mime, tamano, nombre_guardado)
    VALUES (p_usuario_id, p_carpeta_id, p_nombre, p_tipo, p_mime, p_tamano, p_nombre_guardado);

    SET p_nuevo_id = LAST_INSERT_ID();
END //
DELIMITER ;

-- Procedimiento almacenado 2: Nos permite compartir un archivo en base al correo de un usuario o actualizar los permisos del archivo
DROP PROCEDURE IF EXISTS sp_compartir_archivo;
DELIMITER //
CREATE PROCEDURE sp_compartir_archivo(
    IN p_archivo_id INT,
    IN p_propietario_id INT,
    IN p_correo_destino VARCHAR(120),
    IN p_permiso ENUM('lectura', 'edicion')
)
BEGIN
    DECLARE v_destino_id INT DEFAULT NULL;

    -- 1. Buscar el ID del usuario destinatario por su correo
    SELECT id INTO v_destino_id
    FROM usuarios
    WHERE correo = p_correo_destino AND activo = TRUE
    LIMIT 1;

    -- 2. Validar que el correo exista
    IF v_destino_id IS NULL THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'No se encontró ningún usuario activo con ese correo.';
    END IF;

    -- 3. Insertar en archivos_compartidos (o actualizar permiso si ya estaba compartido)
    INSERT INTO archivos_compartidos (archivo_id, propietario_id, usuario_destino_id, permiso)
    VALUES (p_archivo_id, p_propietario_id, v_destino_id, p_permiso)
    ON DUPLICATE KEY UPDATE permiso = p_permiso;

    -- 4. Marcar el archivo como compartido en la tabla principal
    UPDATE archivos
    SET compartido = TRUE
    WHERE id = p_archivo_id AND usuario_id = p_propietario_id;
END //
DELIMITER ;

-- Triggers
DROP TRIGGER IF EXISTS trg_archivos_after_insert;
DROP TRIGGER IF EXISTS trg_archivos_after_update;
DROP TRIGGER IF EXISTS trg_archivos_after_delete;
DROP TRIGGER IF EXISTS trg_compartidos_after_delete;
DROP TRIGGER IF EXISTS trg_validar_hash_usuario;

DELIMITER //
-- Trigger 1: Registrar cada subida o carpeta nueva
CREATE TRIGGER trg_archivos_after_insert
AFTER INSERT ON archivos
FOR EACH ROW
BEGIN
    INSERT INTO bitacora_auditoria (tabla_afectada, accion, registro_id, usuario_id, descripcion)
    VALUES (
        'archivos',
        'INSERT',
        NEW.id,
        NEW.usuario_id,
        CONCAT('Creó "', NEW.nombre, '" (', NEW.tipo, ')')
    );
END //

-- Trigger 2: Registrar envío a papelera, restauración o renombrado
CREATE TRIGGER trg_archivos_after_update
AFTER UPDATE ON archivos
FOR EACH ROW
BEGIN
    IF OLD.en_papelera = FALSE AND NEW.en_papelera = TRUE THEN
        INSERT INTO bitacora_auditoria (tabla_afectada, accion, registro_id, usuario_id, descripcion)
        VALUES ('archivos', 'UPDATE', NEW.id, NEW.usuario_id, CONCAT('Movió a la papelera: "', NEW.nombre, '"'));
        
    ELSEIF OLD.en_papelera = TRUE AND NEW.en_papelera = FALSE THEN
        INSERT INTO bitacora_auditoria (tabla_afectada, accion, registro_id, usuario_id, descripcion)
        VALUES ('archivos', 'UPDATE', NEW.id, NEW.usuario_id, CONCAT('Restauró de la papelera: "', NEW.nombre, '"'));
        
    ELSEIF OLD.nombre <> NEW.nombre THEN
        INSERT INTO bitacora_auditoria (tabla_afectada, accion, registro_id, usuario_id, descripcion)
        VALUES ('archivos', 'UPDATE', NEW.id, NEW.usuario_id, CONCAT('Renombró "', OLD.nombre, '" a "', NEW.nombre, '"'));
    END IF;
END //

-- Trigger 3: Registrar eliminación definitiva
CREATE TRIGGER trg_archivos_after_delete
AFTER DELETE ON archivos
FOR EACH ROW
BEGIN
    INSERT INTO bitacora_auditoria (tabla_afectada, accion, registro_id, usuario_id, descripcion)
    VALUES (
        'archivos',
        'DELETE',
        OLD.id,
        OLD.usuario_id,
        CONCAT('Eliminó definitivamente: "', OLD.nombre, '"')
    );
END //

-- Trigger 4: Si se deja de compartir con todos, apagar bandera
CREATE TRIGGER trg_compartidos_after_delete
AFTER DELETE ON archivos_compartidos
FOR EACH ROW
BEGIN
    DECLARE v_restantes INT DEFAULT 0;

    SELECT COUNT(*) INTO v_restantes
    FROM archivos_compartidos
    WHERE archivo_id = OLD.archivo_id;

    IF v_restantes = 0 THEN
        UPDATE archivos
        SET compartido = FALSE
        WHERE id = OLD.archivo_id;
    END IF;
END //

-- Trigger 5: Bloquea cualquier intento de guardar contraseñas en texto plano o hashes débiles.
CREATE TRIGGER trg_validar_hash_usuario
BEFORE INSERT ON usuarios
FOR EACH ROW
BEGIN
    IF CHAR_LENGTH(NEW.password_hash) < 60 OR (NEW.password_hash NOT LIKE '$2y$%' AND NEW.password_hash NOT LIKE '$argon2%') THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Error de seguridad: La contraseña debe almacenarse con un hash Bcrypt o Argon2id válido.';
    END IF;
END //
DELIMITER ;

-- Transaction 1: Nos permite procesar el pago y actualización del plan.
DROP PROCEDURE IF EXISTS sp_procesar_suscripcion;
DELIMITER //
CREATE PROCEDURE sp_procesar_suscripcion(
    IN  p_usuario_id INT,
    IN  p_plan_id INT,
    IN  p_metodo_pago ENUM('tarjeta', 'transferencia', 'paypal'),
    IN  p_dato_fiscal VARCHAR(100),
    IN  p_llave_aes VARCHAR(100),
    OUT p_pago_id INT
)
BEGIN
    DECLARE v_precio_plan DECIMAL(8,2) DEFAULT NULL;
    DECLARE v_usuario_existe INT DEFAULT 0;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;
    START TRANSACTION;

        -- 1. Obtener el precio real del plan desde la BD
        SELECT precio_mensual INTO v_precio_plan
        FROM planes
        WHERE id = p_plan_id AND activo = TRUE
        LIMIT 1;

        IF v_precio_plan IS NULL THEN
            SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Error: El plan seleccionado no existe o no está disponible.';
        END IF;

        -- 2. Verificar que el usuario exista y esté activo
        SELECT COUNT(*) INTO v_usuario_existe
        FROM usuarios
        WHERE id = p_usuario_id AND activo = TRUE;

        IF v_usuario_existe = 0 THEN
            SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Error: El usuario no existe o está suspendido.';
        END IF;

        -- 3. Primera tabla afectada: Registrar el pago cifrado en `pagos`
        INSERT INTO pagos (usuario_id, plan_id, monto, metodo_pago, dato_fiscal_cifrado, estado)
        VALUES (
            p_usuario_id,
            p_plan_id,
            v_precio_plan,
            p_metodo_pago,
            AES_ENCRYPT(p_dato_fiscal, p_llave_aes),
            'completado'
        );

        SET p_pago_id = LAST_INSERT_ID();

        -- 4. Segunda tabla afectada: Actualizar el plan activo en `usuarios`
        UPDATE usuarios
        SET plan_id = p_plan_id
        WHERE id = p_usuario_id;

        -- 5. Tercera tabla afectada: Registrar movimiento en `bitacora_auditoria`
        INSERT INTO bitacora_auditoria (tabla_afectada, accion, registro_id, usuario_id, descripcion)
        VALUES (
            'pagos',
            'INSERT',
            p_pago_id,
            p_usuario_id,
            CONCAT('Contrató el plan ID ', p_plan_id, ' por $', v_precio_plan)
        );
    COMMIT;
END //
DELIMITER ;

-- ==========================================================
-- 1. PLANES (IDs: 1 = Básico, 2 = Pro, 3 = Master)
-- ==========================================================
INSERT INTO planes (clave, nombre, precio_mensual, limite_gb, descripcion, caracteristicas, destacado, activo, orden) VALUES
    ('basico', 'Básico',  5.00, 10, 'Para guardar lo importante sin complicarte.',
     'Funciones básicas de guardado\nSoporte estándar por correo', FALSE, TRUE, 1),
    ('pro',    'Pro',    10.00, 20, 'Para compartir y trabajar en equipo.',
     'Acceso compartido avanzado\nSoporte prioritario\nFunciones de seguridad reforzada', TRUE, TRUE, 2),
    ('master', 'Master', 15.00, 50, 'Todo el espacio y la máxima seguridad.',
     'Acceso total y compartido\nSoporte 24/7 dedicado\nCifrado avanzado', FALSE, TRUE, 3);

-- ==========================================================
-- 2. USUARIOS (IDs: 1 = Admin, 2 = Jacobo, 3 = Amukiri, 4 = Carlos)
-- Contraseñas reales de los hashes:
--   admin@temudrive.com → Admin12345
--   los demás           → Temu12345
-- ==========================================================
INSERT INTO usuarios (nombre_usuario, correo, password_hash, rol, plan_id, activo) VALUES
    ('Admin',   'admin@temudrive.com',   '$2y$10$TCJu11/S3p.jWImkgE6Xk.po9Aunb.XhFl341Bf/Qd93NmaydhcvG', 'admin',   3, TRUE),
    ('Jacobo',  'jacobo@temudrive.com',  '$2y$10$d61zwOgYk0quurTsgvBgv.fkL/DrkEQKhjcoc/XYgofSMUTgewfIK', 'usuario', 2, TRUE),
    ('Amukiri', 'amukiri@temudrive.com', '$2y$10$d61zwOgYk0quurTsgvBgv.fkL/DrkEQKhjcoc/XYgofSMUTgewfIK', 'usuario', 3, TRUE),
    ('Carlos',  'carlos@correo.com',     '$2y$10$d61zwOgYk0quurTsgvBgv.fkL/DrkEQKhjcoc/XYgofSMUTgewfIK', 'usuario', 1, TRUE);

-- ==========================================================
-- 3. ARCHIVOS (Carpetas, archivos internos, compartidos y papelera)
-- Nota: Cada INSERT dispara automáticamente trg_archivos_after_insert
-- y llena la tabla bitacora_auditoria.
-- ==========================================================
INSERT INTO archivos (usuario_id, carpeta_id, nombre, tipo, mime, tamano, nombre_guardado, destacado, compartido, en_papelera) VALUES
    -- ID 1: Carpeta raíz de Jacobo
    (2, NULL, 'Tareas UABCS',         'carpeta',    NULL,               0,        NULL,                      TRUE,  FALSE, FALSE),
    -- ID 2: Archivo dentro de "Tareas UABCS" (carpeta_id = 1) compartido con Amukiri
    (2, 1,    'Proyecto_BD.pdf',      'documento',  'application/pdf',  2097152,  'demo_proyecto_bd.pdf',    TRUE,  TRUE,  FALSE),
    -- ID 3: Archivo en raíz de Jacobo
    (2, NULL, 'Jose_Jose_exitos.wav', 'audio',      'audio/wav',        15728640, 'demo_jose_jose.wav',      FALSE, FALSE, FALSE),
    -- ID 4: Video de Amukiri compartido con Jacobo
    (3, NULL, 'Vacaciones_LaPaz.mp4', 'video',      'video/mp4',        52428800, 'demo_vacaciones.mp4',     TRUE,  TRUE,  FALSE),
    -- ID 5: Archivo de Carlos en la papelera (sirve para probar la vista de Papelera y el cálculo de espacio)
    (4, NULL, 'Respaldo_2025.zip',    'comprimido', 'application/zip',  10485760, 'demo_respaldo.zip',       FALSE, FALSE, TRUE);

-- ==========================================================
-- 4. ARCHIVOS COMPARTIDOS (Para probar vw_archivos_compartidos_detalle)
-- ==========================================================
INSERT INTO archivos_compartidos (archivo_id, propietario_id, usuario_destino_id, permiso) VALUES
    (2, 2, 3, 'edicion'), -- Proyecto_BD.pdf (de Jacobo) compartido con Amukiri
    (4, 3, 2, 'lectura'); -- Vacaciones_LaPaz.mp4 (de Amukiri) compartido con Jacobo

-- ==========================================================
-- 5. PAGOS (Cifrados con AES_ENCRYPT usando tu llave)
-- ==========================================================
INSERT INTO pagos (usuario_id, plan_id, monto, metodo_pago, dato_fiscal_cifrado, estado) VALUES
    (2, 2, 10.00, 'tarjeta',       AES_ENCRYPT('4532-8910-4421-8891', 'clave_secreta_temudrive_2026'), 'completado'),
    (3, 3, 15.00, 'transferencia', AES_ENCRYPT('AMUK050814BCS',       'clave_secreta_temudrive_2026'), 'completado');