-- correr como temu_app: TODAS deben fallar con ERROR 1142 (comando denegado)
CREATE TABLE prueba_ddl (id INT);
ALTER TABLE prueba_ddl ADD columna INT;
DROP TABLE prueba_ddl;
-- y esta debe funcionar (permiso de lectura)
SELECT COUNT(*) FROM planes;

-- como correrlo (--force: sigue despues de cada error y muestra los 3):
-- /opt/lampp/bin/mysql --force -u temu_app -p temu_drive < api/sql/prueba_permisos.sql
