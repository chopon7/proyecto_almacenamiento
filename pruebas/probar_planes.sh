#!/usr/bin/env bash
# prueba el crud de planes de una vez y dice PASA / FALLA en cada caso
# uso: bash pruebas/probar_planes.sh   (XAMPP encendido)
# crea un plan "pruebacrud" y lo borra al final; los planes reales no cambian

HOST="${HOST:-http://localhost/proyecto_almacenamiento}"
API="$HOST/api/planes.php"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

pasan=0
fallan=0

# pide algo y guarda el codigo en $codigo y el cuerpo en $cuerpo
# pedir <cookie|-> <metodo> <url> [json]
pedir() {
    local cookie="$1" metodo="$2" url="$3" json="$4"
    local args=(-s -o "$TMP/cuerpo" -w '%{http_code}' -X "$metodo")
    [ "$cookie" != "-" ] && args+=(-b "$TMP/$cookie" -c "$TMP/$cookie")
    [ -n "$json" ] && args+=(-H 'Content-Type: application/json' --data-binary "$json")
    codigo="$(curl "${args[@]}" "$url")"
    cuerpo="$(cat "$TMP/cuerpo")"
}

# revisa el codigo y, si se da, un texto que debe venir en la respuesta
# esperar <nombre> <codigo> [texto]
esperar() {
    local nombre="$1" esperado="$2" texto="$3"
    if [ "$codigo" = "$esperado" ] && { [ -z "$texto" ] || grep -qF -- "$texto" <<<"$cuerpo"; }; then
        echo "PASA   $nombre"
        pasan=$((pasan + 1))
    else
        echo "FALLA  $nombre"
        echo "       esperaba $esperado ${texto:+con '$texto'}, llego $codigo: ${cuerpo:0:160}"
        fallan=$((fallan + 1))
    fi
}

login() { # login <archivo-cookie> <correo> <contrasenia>
    pedir "$1" POST "$HOST/api/auth.php" "{\"action\":\"login\",\"correo\":\"$2\",\"contrasenia\":\"$3\"}"
    [ "$codigo" = "200" ] || { echo "No se pudo iniciar sesion como $2 ($codigo). ¿XAMPP y la base estan encendidos?"; exit 1; }
}

plan() { # plan <clave> <precio> <limite> <descripcion>
    echo "{\"clave\":\"$1\",\"nombre\":\"Prueba CRUD\",\"precio_mensual\":$2,\"limite_gb\":$3,\"descripcion\":\"$4\",\"caracteristicas\":\"Caracteristica uno\\nCaracteristica dos\",\"destacado\":1}"
}

echo "== 1. visitante"
pedir - GET "$API";            esperar "lista publica" 200 '"clave":"basico"'
pedir - GET "$API?id=1";       esperar "un plan por id" 200 '"clave":"basico"'
pedir - GET "$API?id=9999";    esperar "id que no existe -> 404" 404
pedir - POST "$API" "$(plan nosesion 1 1 'No deberia crearse nunca.')"
esperar "crear sin sesion -> 401" 401

echo "== 2. usuario normal"
login usuario jacobo@temudrive.com Temu12345
pedir usuario POST "$API" "$(plan nopuede 1 1 'Un usuario normal no crea planes.')"
esperar "crear como usuario -> 403" 403
pedir usuario PATCH "$API?id=1" '{"nombre":"Hackeado"}';  esperar "editar como usuario -> 403" 403
pedir usuario DELETE "$API?id=1";                         esperar "borrar como usuario -> 403" 403

echo "== 3. admin"
login admin admin@temudrive.com Admin12345

# por si una corrida anterior dejo el plan de prueba
pedir admin GET "$API"
viejo="$(grep -o '"id":[0-9]*,"nombre":"[^"]*","limite_gb":[0-9]*,"precio_mensual":"[^"]*","clave":"pruebacrud"' <<<"$cuerpo" | grep -o '^"id":[0-9]*' | cut -d: -f2)"
[ -n "$viejo" ] && pedir admin DELETE "$API?id=$viejo"

pedir admin GET "$API";  esperar "lista del admin" 200 '"usuarios":'

pedir admin POST "$API" "$(plan pruebacrud 7.5 15 'Plan creado por las pruebas.')"
esperar "crear plan -> 201" 201 '"clave":"pruebacrud"'
nuevo="$(grep -o '"id":[0-9]*' <<<"$cuerpo" | head -1 | cut -d: -f2)"
if [ -z "$nuevo" ]; then
    echo "No se creo el plan de prueba: se saltan las pruebas que lo necesitan."
else
    esperar "el plan nuevo es destacado" 201 '"destacado":1'
    esperar "el plan nuevo es visible" 201 '"activo":1'
fi

pedir admin POST "$API" "$(plan pruebacrud 1 1 'La clave ya existe.')"
esperar "clave repetida -> 409" 409
pedir admin POST "$API" "$(plan 'Pro 2' 1 1 'La clave no es valida.')"
esperar "clave con mayusculas -> 422" 422 '"campo":"clave"'
pedir admin POST "$API" "$(plan preciocero 0 1 'El precio no es valido.')"
esperar "precio 0 -> 422" 422 '"campo":"precio_mensual"'
pedir admin POST "$API" "$(plan espaciocer 1 0 'El espacio no es valido.')"
esperar "espacio 0 -> 422" 422 '"campo":"limite_gb"'
pedir admin POST "$API" "$(plan desccorta 1 1 'Corta')"
esperar "descripcion corta -> 422" 422 '"campo":"descripcion"'
pedir admin POST "$API" '{}';  esperar "crear sin datos -> 422" 422

if [ -n "$nuevo" ]; then
    pedir admin PATCH "$API?id=$nuevo" '{"nombre":"Prueba editada"}'
    esperar "editar nombre" 200 '"nombre":"Prueba editada"'
    pedir admin PATCH "$API?id=$nuevo" '{"destacado":0}'
    esperar "quitar destacado" 200 '"destacado":0'
    pedir admin PATCH "$API?id=$nuevo" '{"activo":0}'
    esperar "ocultar del sitio" 200 '"activo":0'
    pedir - GET "$API"
    if grep -qF '"clave":"pruebacrud"' <<<"$cuerpo"; then codigo="visible"; else codigo="oculto"; fi
    esperar "el oculto no sale en la lista publica" oculto
    pedir admin GET "$API"
    esperar "el oculto si sale en la lista del admin" 200 '"clave":"pruebacrud"'
    pedir admin PATCH "$API?id=$nuevo" '{}';  esperar "editar sin campos -> 400" 400
fi

pedir admin PATCH "$API" '{"nombre":"Sin id"}';           esperar "editar sin id -> 400" 400
pedir admin PATCH "$API?id=9999" '{"nombre":"No existe"}'; esperar "editar uno que no existe -> 404" 404
pedir admin DELETE "$API?id=1";  esperar "borrar plan con usuarios -> 409" 409
pedir admin DELETE "$API";       esperar "borrar sin id -> 400" 400

if [ -n "$nuevo" ]; then
    pedir admin DELETE "$API?id=$nuevo";  esperar "borrar el plan de prueba" 200
    pedir admin GET "$API?id=$nuevo";     esperar "ya no existe -> 404" 404
fi

pedir admin PUT "$API?id=1" '{}';  esperar "metodo no permitido -> 405" 405

echo
echo "Resultado: $pasan pasan, $fallan fallan"
[ "$fallan" -eq 0 ]
