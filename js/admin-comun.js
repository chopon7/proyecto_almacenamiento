// Cosas que usan las dos paginas del panel

export const API_AUTH = "../../api/auth.php";
export const API_USUARIOS = "../../api/usuarios.php";
export const API_PLANES = "../../api/planes.php";
const PAGINA_LOGIN = "../iniciar-sesion.html";
const PAGINA_APP = "../main.html";

const contenido = document.querySelector("#contenido");
const estado = document.querySelector("#estado");
const nombreAdmin = document.querySelector("#admin-nombre");
const botonSalir = document.querySelector("#cerrar-sesion");
const botonTema = document.querySelector(".header__theme");

// fetch que regresa el json o lanza error con el mensaje del servidor
export async function pedir(url, opciones = {}) {
    const config = { credentials: "same-origin", ...opciones };

    if (config.body && typeof config.body !== "string") {
        config.body = JSON.stringify(config.body);
        config.headers = { "Content-Type": "application/json", ...config.headers };
    }

    let respuesta;
    try {
        respuesta = await fetch(url, config);
    } catch {
        throw new Error("No se pudo conectar con el servidor.");
    }

    const datos = await respuesta.json().catch(() => ({}));

    if (!respuesta.ok || datos.ok === false) {
        const error = new Error(datos.error || `Error del servidor (${respuesta.status}).`);
        error.status = respuesta.status;
        error.campo = datos.campo;
        throw error;
    }
    return datos;
}

export function mostrarEstado(texto, esError = false) {
    if (!estado) return;
    estado.textContent = texto;
    estado.classList.toggle("error", esError);
}

export function formatearTamano(bytes) {
    bytes = Number(bytes) || 0;
    if (bytes <= 0) return "0 B";
    const unidades = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), unidades.length - 1);
    return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${unidades[i]}`;
}

export function formatearFecha(fechaSQL) {
    if (!fechaSQL) return "—";
    const fecha = new Date(String(fechaSQL).replace(" ", "T"));
    if (Number.isNaN(fecha.getTime())) return fechaSQL;
    return fecha.toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
}

// guardarTema() viene de tema.js
function actualizarBotonTema() {
    if (!botonTema) return;
    const esClaro = document.documentElement.classList.contains("claro");
    botonTema.setAttribute("aria-label", esClaro ? "Cambiar a tema oscuro" : "Cambiar a tema claro");
}

function conectarTema() {
    actualizarBotonTema();
    botonTema?.addEventListener("click", () => {
        const nuevo = document.documentElement.classList.contains("claro") ? "oscuro" : "claro";
        guardarTema(nuevo);
        actualizarBotonTema();
    });
}

async function cerrarSesion() {
    const { isConfirmed } = await Swal.fire({
        title: "¿Cerrar sesión?",
        text: "Tendrás que volver a iniciar sesión para entrar al panel.",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Cerrar sesión",
        cancelButtonText: "Cancelar",
        reverseButtons: true,
        customClass: {
            popup: "swal-tema",
            confirmButton: "button button--peligro",
            cancelButton: "button button--secondary",
        },
        buttonsStyling: false,
    });
    if (!isConfirmed) return;

    try {
        await pedir(API_AUTH, { method: "POST", body: { action: "logout" } });
    } catch (error) {
        console.error(error); // igual lo mandamos al login
    }
    window.location.href = PAGINA_LOGIN;
}

// revisa que sea admin y muestra la pagina
// (lo que protege de verdad es requiereAdmin() en php)
export async function iniciarPanel() {
    conectarTema();
    botonSalir?.addEventListener("click", cerrarSesion);

    let usuario;
    try {
        const datos = await pedir(API_AUTH);
        if (!datos.autenticado) {
            window.location.replace(PAGINA_LOGIN);
            return null;
        }
        usuario = datos.usuario;
    } catch (error) {
        if (contenido) contenido.hidden = false;
        mostrarEstado(error.message, true);
        return null;
    }

    if (usuario.rol !== "admin") {
        window.location.replace(PAGINA_APP);
        return null;
    }

    if (nombreAdmin) nombreAdmin.textContent = usuario.nombre;
    if (contenido) contenido.hidden = false;
    return usuario;
}

export function ponerNombreAdmin(nombre) {
    if (nombreAdmin) nombreAdmin.textContent = nombre;
}
