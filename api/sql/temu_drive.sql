/*
-- Base de datos de Temu Drive.
-- Ejecútalo en phpMyAdmin (pestaña SQL) o con: mysql -u root < api/sql/temu_drive.sql

CREATE DATABASE IF NOT EXISTS temu_drive CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE temu_drive;

CREATE TABLE IF NOT EXISTS archivos (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    usuario_id  INT UNSIGNED NOT NULL,           -- dueño del archivo: cada usuario solo ve los suyos
    nombre      VARCHAR(255) NOT NULL,
    tipo        VARCHAR(20)  NOT NULL,           -- carpeta, documento, audio, video, imagen, datos, comprimido
    propietario VARCHAR(50)  NOT NULL,           -- el texto que muestra la tarjeta ("Tú", "Amukiri"...)
    fecha       DATE         NOT NULL
);

-- Los mismos archivos de data/archivos.json, para el usuario 1
INSERT INTO archivos (usuario_id, nombre, tipo, propietario, fecha) VALUES
    (1, 'Reporte de usuarios.pdf',    'documento',  'Tú',      '2026-10-30'),
    (1, 'Jose jose musica chida.wav', 'audio',      'Tú',      '2026-10-30'),
    (1, 'Vacaciones.mp4',             'video',      'Amukiri', '2026-11-02'),
    (1, 'Foto perfil.png',            'imagen',     'Tú',      '2026-11-05'),
    (1, 'Ventas 2026.csv',            'datos',      'Jacobo',  '2026-11-08'),
    (1, 'Respaldo.zip',               'comprimido', 'Tú',      '2026-11-10');
*/


CREATE DATABASE IF NOT EXISTS temu_drive CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE temu_drive;

DROP TABLE IF EXISTS archivos;
DROP TABLE IF EXISTS usuarios;
DROP TABLE IF EXISTS planes;

-- Lo que se muestra en el index, en Ofertas y en la página de detalle. Lo edita el administrador.
CREATE TABLE planes (
    id              TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    clave           VARCHAR(20)  NOT NULL UNIQUE,      -- basico, pro, master: va en la URL (?plan=pro)
    nombre          VARCHAR(50)  NOT NULL,
    precio_mensual  DECIMAL(8,2) NOT NULL DEFAULT 0,
    limite_gb       SMALLINT UNSIGNED NOT NULL,
    descripcion     VARCHAR(255) NOT NULL,
    caracteristicas TEXT         NOT NULL,             -- una característica por línea
    destacado       TINYINT(1)   NOT NULL DEFAULT 0,   -- la etiqueta "Popular"
    activo          TINYINT(1)   NOT NULL DEFAULT 1,   -- 0 = no se muestra en el sitio
    orden           TINYINT UNSIGNED NOT NULL DEFAULT 0
);

CREATE TABLE usuarios (
    id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nombre_usuario   VARCHAR(50)  NOT NULL,
    correo           VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    rol              ENUM('usuario', 'admin') NOT NULL DEFAULT 'usuario',
    plan_id          TINYINT UNSIGNED NOT NULL,
    activo           TINYINT(1) NOT NULL DEFAULT 1,     -- 0 = suspendido por el administrador
    fecha_registro   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (plan_id) REFERENCES planes(id)        -- no deja borrar un plan que alguien usa
);

CREATE TABLE archivos (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    usuario_id      INT UNSIGNED NOT NULL,
    carpeta_id      INT UNSIGNED NULL,           -- NULL = está en "Mi unidad"
    nombre          VARCHAR(255) NOT NULL,       -- el nombre que ve el usuario
    tipo            VARCHAR(20)  NOT NULL,       -- carpeta, documento, imagen, audio, video, datos, comprimido, web, ejecutable, sistema, otro
    mime            VARCHAR(100) NULL,           -- por ejemplo image/png (NULL en carpetas)
    tamano          BIGINT UNSIGNED NOT NULL DEFAULT 0,  -- en bytes
    nombre_guardado VARCHAR(50)  NULL,           -- nombre del archivo en el disco (NULL en carpetas)
    destacado       TINYINT(1) NOT NULL DEFAULT 0,
    compartido      TINYINT(1) NOT NULL DEFAULT 0,
    en_papelera     TINYINT(1) NOT NULL DEFAULT 0,
    creado          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    modificado      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    FOREIGN KEY (carpeta_id) REFERENCES archivos(id),   -- no deja borrar una carpeta con cosas dentro
    INDEX idx_usuario_papelera (usuario_id, en_papelera)
);

-- ===== Datos de prueba =====
-- Contraseñas de prueba (solo para XAMPP; cámbialas en el servidor publicado, capítulo 18):
--   admin@temudrive.com  → Admin12345   (administrador)
--   los demás            → Temu12345

INSERT INTO planes (clave, nombre, precio_mensual, limite_gb, descripcion, caracteristicas, destacado, orden) VALUES
    ('basico', 'Básico',  5.00, 10, 'Para guardar lo importante sin complicarte.',
     'Funciones básicas de guardado\nSoporte estándar por correo', 0, 1),
    ('pro',    'Pro',    10.00, 20, 'Para compartir y trabajar en equipo.',
     'Acceso compartido avanzado\nSoporte prioritario\nFunciones de seguridad reforzada', 1, 2),
    ('master', 'Master', 15.00, 50, 'Todo el espacio y la máxima seguridad.',
     'Acceso total y compartido\nSoporte 24/7 dedicado\nCifrado avanzado', 0, 3);

INSERT INTO usuarios (nombre_usuario, correo, contrasenia_hash, rol, plan_id) VALUES
    ('Admin',   'admin@temudrive.com',   '$2y$10$TCJu11/S3p.jWImkgE6Xk.po9Aunb.XhFl341Bf/Qd93NmaydhcvG', 'admin',   3),
    ('Jacobo',  'jacobo@temudrive.com',  '$2y$10$d61zwOgYk0quurTsgvBgv.fkL/DrkEQKhjcoc/XYgofSMUTgewfIK', 'usuario', 2),
    ('Amukiri', 'amukiri@temudrive.com', '$2y$10$d61zwOgYk0quurTsgvBgv.fkL/DrkEQKhjcoc/XYgofSMUTgewfIK', 'usuario', 3),
    ('Carlos',  'carlos@correo.com',     '$2y$10$d61zwOgYk0quurTsgvBgv.fkL/DrkEQKhjcoc/XYgofSMUTgewfIK', 'usuario', 1);

-- Una carpeta para el usuario 2. Los archivos de prueba se SUBEN con la página o con pruebas.http,
-- para que existan de verdad en el disco.
INSERT INTO archivos (usuario_id, nombre, tipo) VALUES (5, 'Tareas', 'carpeta');
