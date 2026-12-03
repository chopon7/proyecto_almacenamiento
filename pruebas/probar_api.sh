#!/usr/bin/env bash
# prueba archivos, descargas, cuenta, usuarios, registro y pagos de una vez (PASA / FALLA)
# uso: bash pruebas/probar_api.sh   (XAMPP encendido, base con los datos de prueba)
# todo lo que crea lo borra al final; los datos de prueba no cambian

HOST="${HOST:-http://localhost/proyecto_almacenamiento}"
API="$HOST/api"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
pasan=0; fallan=0

# pedir <cookie> <metodo> <url> [json]   (o archivo con @ruta para subir)
pedir() {
    local cookie="$1" metodo="$2" url="$3" dato="$4"
    local args=(-s -o "$TMP/cuerpo" -w '%{http_code}' -X "$metodo" -b "$TMP/$cookie" -c "$TMP/$cookie")
    if [[ "$dato" == @* ]]; then args+=(-F "archivo=$dato")
    elif [ -n "$dato" ]; then args+=(-H 'Content-Type: application/json' --data-binary "$dato"); fi
    codigo="$(curl "${args[@]}" "$url")"
    cuerpo="$(cat "$TMP/cuerpo")"
}
esperar() { # esperar <nombre> <codigo> [texto]
    if [ "$codigo" = "$2" ] && { [ -z "$3" ] || grep -qF -- "$3" <<<"$cuerpo"; }; then
        echo "PASA   $1"; pasan=$((pasan + 1))
    else
        echo "FALLA  $1"; echo "       esperaba $2 ${3:+con '$3'}, llego $codigo: ${cuerpo:0:150}"; fallan=$((fallan + 1))
    fi
}
login() { pedir "$1" POST "$API/auth.php" "{\"action\":\"login\",\"correo\":\"$2\",\"contrasenia\":\"$3\"}"; }
id_de() { grep -o '"id":[0-9]*' <<<"$cuerpo" | head -1 | cut -d: -f2; }

printf 'prueba de descarga\n' > "$TMP/prueba.txt"
printf '<?php echo 1;' > "$TMP/malo.php"

echo "== sesion"
login jacobo jacobo@temudrive.com Temu12345;  esperar "login usuario" 200 '"rol":"usuario"'
login admin admin@temudrive.com Admin12345;   esperar "login admin" 200 '"rol":"admin"'
login nadie x@x.com mala;                     esperar "login incorrecto -> 401" 401
pedir jacobo GET "$API/auth.php";             esperar "sesion activa" 200 '"autenticado":true'

echo "== cuenta"
pedir jacobo GET "$API/cuenta.php";           esperar "mi cuenta (vista de espacio)" 200 '"limite_gb"'
pedir jacobo POST "$API/cuenta.php?accion=verificar" '{"contrasenia":"mala"}'; esperar "contrasena actual mala -> 401" 401

echo "== archivos"
pedir jacobo GET "$API/archivos.php";         esperar "listar mis archivos" 200 '"Tareas UABCS"'
pedir jacobo GET "$API/archivos.php?id=1";    esperar "un archivo por id" 200 '"Tareas UABCS"'
pedir jacobo GET "$API/archivos.php?id=4";    esperar "archivo de otro -> 404" 404
pedir jacobo GET "$API/archivos.php?vista=compartidos"; esperar "compartidos conmigo (vista)" 200 '"Vacaciones_LaPaz.mp4"'
pedir jacobo GET "$API/archivos.php?bitacora=1"; esperar "bitacora (triggers)" 200 '"accion"'
pedir jacobo POST "$API/archivos.php" '{"nombre":"Carpeta prueba API","tipo":"carpeta"}'; esperar "crear carpeta" 201 '"tipo":"carpeta"'
carpeta="$(id_de)"
pedir jacobo POST "$API/archivos.php" "@$TMP/prueba.txt"; esperar "subir archivo (procedimiento)" 201 '"nombre":"prueba.txt"'
archivo="$(id_de)"
pedir jacobo POST "$API/archivos.php" "@$TMP/malo.php"; esperar "subir .php -> 422" 422
pedir jacobo PUT "$API/archivos.php?id=$archivo" '{"nombre":"renombrado.txt","tipo":"documento"}'; esperar "renombrar" 200 '"renombrado.txt"'
pedir jacobo PUT "$API/archivos.php?id=$archivo" '{"nombre":"x","tipo":"carpeta"}'; esperar "convertir en carpeta -> 422" 422
pedir jacobo PATCH "$API/archivos.php?id=$archivo" "{\"carpeta_id\":$carpeta}"; esperar "guardar en carpeta" 200 "\"carpeta_id\":$carpeta"
pedir jacobo PATCH "$API/archivos.php?id=$carpeta" "{\"carpeta_id\":$carpeta}"; esperar "carpeta dentro de si misma -> 422" 422
pedir jacobo PATCH "$API/archivos.php?id=$archivo" '{"destacado":1}'; esperar "destacar" 200 '"destacado":1'
pedir jacobo POST "$API/archivos.php?accion=compartir" "{\"archivo_id\":$archivo,\"correo_destino\":\"amukiri@temudrive.com\",\"permiso\":\"lectura\"}"
esperar "compartir (procedimiento)" 200 '"ok":true'

echo "== descargar"
pedir jacobo GET "$API/descargar.php?id=$archivo"; esperar "descargar" 200 'prueba de descarga'
login amukiri amukiri@temudrive.com Temu12345
pedir amukiri GET "$API/descargar.php?id=$archivo"; esperar "descargar lo que me compartieron" 200 'prueba de descarga'
login carlos carlos@correo.com Temu12345
pedir carlos GET "$API/descargar.php?id=$archivo";  esperar "descargar lo de otro -> 404" 404
pedir jacobo DELETE "$API/archivos.php?accion=dejar_compartir&id=$archivo"; esperar "dejar de compartir" 200 '"ok":true'

echo "== papelera"
pedir jacobo PATCH "$API/archivos.php?id=$carpeta" '{"en_papelera":1}'; esperar "carpeta a la papelera" 200 '"en_papelera":1'
pedir jacobo DELETE "$API/archivos.php?id=$carpeta"; esperar "borrar carpeta con algo dentro -> 409" 409
pedir jacobo PATCH "$API/archivos.php?id=$archivo" '{"en_papelera":1}'; esperar "archivo a la papelera" 200 '"en_papelera":1'
pedir jacobo DELETE "$API/archivos.php?accion=vaciar_papelera"; esperar "vaciar papelera" 200 '"eliminados":2'

echo "== usuarios (admin)"
pedir jacobo GET "$API/usuarios.php";               esperar "usuario normal -> 403" 403
pedir admin GET "$API/usuarios.php";                esperar "listar usuarios" 200 '"admin@temudrive.com"'
pedir admin GET "$API/usuarios.php?resumen=1";      esperar "resumen del panel" 200 '"usuarios"'
pedir admin GET "$API/usuarios.php?planes=1";       esperar "planes para los select" 200 '"basico"'
pedir admin POST "$API/usuarios.php" '{"nombre_usuario":"Prueba API","correo":"api@prueba.com","contrasenia":"Prueba12345","plan_id":1,"rol":"usuario"}'
esperar "crear usuario" 201 '"api@prueba.com"'
nuevo="$(id_de)"
pedir admin POST "$API/usuarios.php" '{"nombre_usuario":"Repetido","correo":"api@prueba.com","contrasenia":"Prueba12345","plan_id":1,"rol":"usuario"}'
esperar "correo repetido -> 409" 409
pedir admin PATCH "$API/usuarios.php?id=$nuevo" '{"nombre_usuario":"Prueba editada"}'; esperar "editar usuario" 200 '"Prueba editada"'
pedir admin PATCH "$API/usuarios.php?id=1" '{"rol":"usuario"}'; esperar "quitarse el rol a si mismo -> 403" 403

echo "== registro, pagos y borrado"
pedir nuevo POST "$API/auth.php" '{"action":"register","nombre_usuario":"Registro API","correo":"registro@prueba.com","contrasenia":"Prueba12345","plan":"basico","metodo_pago":"tarjeta","dato_fiscal":"4111-1111-1111-1111","terminos_aceptados":true}'
esperar "registro (transaccion + cifrado)" 201 '"ok":true'
pedir nuevo POST "$API/auth.php" '{"action":"register","nombre_usuario":"Registro API","correo":"registro@prueba.com","contrasenia":"Prueba12345","plan":"basico","metodo_pago":"tarjeta","dato_fiscal":"4111-1111-1111-1111","terminos_aceptados":true}'
esperar "registro con correo repetido -> 409" 409
login registrado registro@prueba.com Prueba12345
pedir registrado GET "$API/pagos.php";   esperar "mis pagos (descifrados)" 200 '4111-1111-1111-1111'
pedir registrado DELETE "$API/cuenta.php" '{"contrasenia":"Prueba12345"}'; esperar "borrar cuenta con pagos -> 409" 409
pedir admin GET "$API/pagos.php";        esperar "admin ve todos los pagos" 200 '"Jacobo"'
pedir admin DELETE "$API/usuarios.php?id=$nuevo"; esperar "borrar usuario sin pagos" 200
login api api@prueba.com Prueba12345;   esperar "el usuario borrado ya no entra -> 401" 401
pedir jacobo POST "$API/auth.php" '{"action":"logout"}'; esperar "cerrar sesion" 200

# limpieza: el registrado tiene un pago, asi que no se puede borrar por la API (por diseño)
/opt/lampp/bin/mysql -u root temu_drive -e "DELETE FROM pagos WHERE usuario_id IN (SELECT id FROM usuarios WHERE correo='registro@prueba.com'); DELETE FROM usuarios WHERE correo IN ('registro@prueba.com','api@prueba.com');" 2>/dev/null

echo
echo "Resultado: $pasan pasan, $fallan fallan"
[ "$fallan" -eq 0 ]
