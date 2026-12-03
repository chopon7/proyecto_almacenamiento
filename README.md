# ☁️ Temu Drive
 **Una solución ligera, segura e intuitiva para el almacenamiento y gestión de archivos en la nube.**
 
 ## 📋 Acerca del Proyecto

**Temu Drive** es una aplicación web inspirada en los servicios modernos de almacenamiento en la nube (estilo Google Drive). Diseñada con un enfoque centrado en la usabilidad, rendimiento y organización de la información, permite a los usuarios centralizar sus documentos, imágenes y respaldos en un entorno accesible desde cualquier lugar.

> 🎯**Objetivo:** Ofrecer una alternativa eficiente y ordenada para la gestión documental personal y colaborativa, minimizando la carga cognitiva del usuario a través de una interfaz limpia y responsiva.

## 👥 Equipo de desarrollo
| Nombre | Ocupación | 
| :--- | :--- |
| **Jacobo Rodríguez** | *POR DEFINIR* |
| **Amukiri Romero** | *POR DEFINIR* |

## 📅 Información académica
- Materia: Programación Web.
- Semestre: 5to
- Periodo: 2026-II
- Carrera: Ingeniería de desarrollo de software

## 🛠️ Arquitectura y Tecnologías

### **Frontend**
| Tecnología |
| :--- |
| **HTML** |
| **CSS** |
| **JavaScript** |

### **Backend**
| Tecnología |
| :--- |
| **Servidor** |
| **Base de Datos** |
| **Almacenamiento** |

## 🕧 Horario de la materia

| Dia de la semana  | Hora |
| ------------- |:-------------:|
| Lunes    | 10:00 am - 11:30 am     |
| Martes      | 11:30 am - 13:00 pm   |
| Miércoles      | 8:30 am - 10:00 am     |

## 🔗 Enlaces
- **Repositorio Oficial:** https://github.com/chopon7/proyecto_almacenamiento
- **Link de entrega de proyectos:** https://enlinea2026-2.uabcs.mx

## 📌 Estado del proyecto
  🟡 En desarrollo

Este README será actualizado conforme avance el proyecto y se definan sus funcionalidades, tecnologías y requisitos definitivos.

## 📄 Licencia

La información sobre licencia y condiciones de uso será agregada cuando corresponda.


## 🗄️ Base de datos y permisos

### Instalación
1. Inicia XAMPP y enciende **Apache** y **MySQL**.
2. Importa la base **como root** (phpMyAdmin → servidor → Importar → `api/sql/temu_drive.sql`), o en la terminal:
   `/opt/lampp/bin/mysql -u root < api/sql/temu_drive.sql`
   El script crea la base, las tablas, vistas, procedimientos, triggers, los datos de prueba **y el usuario `temu_app`**.
3. Copia `api/config.ejemplo.php` como `api/config.php` y escribe la contraseña de `temu_app` y la llave `aes_key`.
   La página **nunca** se conecta con `root`, solo con `temu_app`.
4. Abre `http://localhost/proyecto_almacenamiento/`.

### Usuarios de MySQL
| Usuario | Para qué | Permisos |
| :--- | :--- | :--- |
| `root` | Solo para instalar (crea tablas, vistas, procedimientos y triggers) | Todos |
| `temu_app` | Lo usa la página web (`api/config.php`) | `SELECT, INSERT, UPDATE, DELETE, EXECUTE` sobre `temu_drive` |

### Prueba de comando DDL bloqueado
Demuestra que el usuario de la aplicación **no puede** cambiar la estructura de la base:
1. Ver sus permisos:
   `/opt/lampp/bin/mysql -u temu_app -p temu_drive -e "SHOW GRANTS"`
   → solo aparecen `SELECT, INSERT, UPDATE, DELETE, EXECUTE`.
2. Correr la prueba (`--force` sigue después de cada error, así se ven todos):
   `/opt/lampp/bin/mysql --force -u temu_app -p temu_drive < api/sql/prueba_permisos.sql`
3. Resultado esperado:
   - `CREATE TABLE` → `ERROR 1142 … CREATE command denied to user 'temu_app'`
   - `ALTER TABLE` → `ERROR 1142 … ALTER command denied`
   - `DROP TABLE` → `ERROR 1142 … DROP command denied`
   - `SELECT COUNT(*) FROM planes` → sí funciona (permiso de lectura).

La prueba usa una tabla que no existe (`prueba_ddl`), así que no cambia nada aunque se corra varias veces.

### Estructura (MVC)
- **Modelo** – `api/modelos/` (`Archivo`, `Usuario`, `Plan`, `Pago`): todas las consultas SQL, vistas y procedimientos. Bloqueada por URL con `.htaccess`.
- **Controlador** – `api/*.php`: recibe la petición, revisa la sesión, valida y responde en JSON. No tiene SQL.
- **Vista** – `index.html`, `pages/`, `css/` y `js/`: la interfaz; pide y manda datos con `fetch`.

### Servidor gratuito (InfinityFree)
El hosting gratuito no permite crear vistas, procedimientos ni triggers (`#1142 CREATE VIEW comando denegado`, el mismo tipo de bloqueo que la prueba DDL).
Por eso en su `api/config.php` va `'objetos_bd' => false`: los modelos hacen la misma lógica en PHP (mismas consultas, misma transacción y los mismos mensajes, y escriben la bitácora).
En XAMPP (`'objetos_bd' => true`, el valor por defecto) se usan las vistas, procedimientos y triggers reales de la base.

### Pruebas automáticas
- `bash pruebas/probar_api.sh` – archivos, descargas, cuenta, usuarios, registro y pagos (44 casos).
- `bash pruebas/probar_planes.sh` – CRUD de planes (30 casos).
