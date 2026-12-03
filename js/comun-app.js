// Lo comun de las paginas con sesion (main.html y configuracion.html):
// revisa la sesion, nombre en el menu de cuenta, barra de almacenamiento y cerrar sesion

export const API_AUTH = "../api/auth.php";
export const API_CUENTA = "../api/cuenta.php";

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
        throw new Error("No se pudo conectar con el servidor. Revisa tu conexión.");
    }
    if (respuesta.status === 204) return {};

    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok || datos.ok === false) {
        const error = new Error(datos.error || `Error del servidor (${respuesta.status}).`);
        error.status = respuesta.status;
        error.campo = datos.campo;
        throw error;
    }
    return datos;
}

export function formatearTamano(bytes) {
    bytes = Number(bytes) || 0;
    if (bytes <= 0) return "0 B";
    const unidades = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), unidades.length - 1);
    return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${unidades[i]}`;
}

// mismo estilo de sweetalert que el resto del sitio
export const SWAL_TEMA = {
    customClass: {
        popup: "swal-tema",
        confirmButton: "button button--primary",
        cancelButton: "button button--secondary",
        denyButton: "button button--peligro",
    },
    buttonsStyling: false,
};

async function cerrarSesion(e) {
    e.preventDefault();
    const { isConfirmed } = await Swal.fire({
        ...SWAL_TEMA,
        customClass: { ...SWAL_TEMA.customClass, confirmButton: "button button--peligro" },
        title: "¿Cerrar sesión?",
        text: "Tendrás que escribir tu correo y contraseña para volver a entrar.",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Cerrar sesión",
        cancelButtonText: "Cancelar",
        reverseButtons: true,
        showLoaderOnConfirm: true,
        allowOutsideClick: () => !Swal.isLoading(),
        preConfirm: async () => {
            try {
                await pedir(API_AUTH, { method: "POST", body: { action: "logout" } });
                return true;
            } catch (error) {
                Swal.showValidationMessage(`No se pudo cerrar la sesión. ${error.message}`);
                return false;
            }
        },
    });
    // replace: que "atras" no regrese a la pagina con sesion
    if (isConfirmed) location.replace("../index.html");
}

function ponerNombre(nombre) {
    document.querySelector(".header__cuenta-boton")?.setAttribute("aria-label", `Opciones de cuenta de ${nombre}`);
    const perfil = document.querySelector('[data-cuenta="perfil"]');
    if (perfil) {
        // el icono se queda, solo cambia el texto
        perfil.lastChild.textContent = nombre;
        perfil.title = "Mi perfil";
    }
}

// barra de almacenamiento del menu lateral (main.html) con los datos reales
export function pintarAlmacenamiento(cuenta) {
    const barra = document.querySelector(".sidebar__barra");
    if (!barra) return;
    const limite = cuenta.limite_gb * 1024 ** 3;
    const porcentaje = Math.min(100, Math.round((cuenta.espacio_usado / limite) * 100));
    barra.setAttribute("aria-valuenow", String(porcentaje));
    barra.setAttribute("aria-valuetext", `${porcentaje} % usado`);
    barra.querySelector(".sidebar__barra-progreso").style.width = `${Math.max(porcentaje, 1)}%`;
    document.querySelector(".sidebar__almacenamiento-texto").textContent =
        `${formatearTamano(cuenta.espacio_usado)} de ${cuenta.limite_gb} GB usados · plan ${cuenta.plan_nombre}`;
}

// revisa la sesion; sin sesion manda al login. Regresa los datos de la cuenta.
export async function iniciarApp() {
    document.querySelector('[data-cuenta="salir"]')?.addEventListener("click", cerrarSesion);

    let cuenta;
    try {
        cuenta = await pedir(API_CUENTA);
    } catch (error) {
        if (error.status === 401 || error.status === 404) {
            location.replace("iniciar-sesion.html");
            return null;
        }
        console.error(error);
        return null;
    }
    ponerNombre(cuenta.nombre_usuario);
    pintarAlmacenamiento(cuenta);
    return cuenta;
}

// si regresa con el boton "atras" despues de cerrar sesion, vuelve a revisar
window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
});
