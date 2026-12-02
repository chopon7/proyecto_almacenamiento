const header = document.querySelector(".header");
const burger = document.querySelector(".header__burger");
const nav = document.querySelector(".header__nav");

const modo = document.querySelector(".header__theme")

function setMenu(open) {
    header.classList.toggle("header--open", open);
    burger?.setAttribute("aria-expanded", String(open));
    burger?.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
}
// guardarTema() viene de tema.js, que se carga antes en el <head>
function setModo() {
    const nuevo = document.documentElement.classList.contains("claro") ? "oscuro" : "claro";
    guardarTema(nuevo);
    actualizarBotonTema();
}

// El aria-label dice lo que pasará al hacer clic
function actualizarBotonTema() {
    if (!modo) return;
    const esClaro = document.documentElement.classList.contains("claro");
    modo.setAttribute("aria-label", esClaro ? "Cambiar a tema oscuro" : "Cambiar a tema claro");
}
actualizarBotonTema();

if (modo) {
    modo.addEventListener("click", () => {
        setModo();
    });
}

burger?.addEventListener("click", () => {
    setMenu(!header.classList.contains("header--open"));
});

header.addEventListener("click", (e) => {
    if (!burger.contains(e.target)) setMenu(false);
});

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setMenu(false);
});

document.addEventListener("click", (e) => {
    if (!header.contains(e.target)) setMenu(false);
});


const botonPaqueteSeleccionado = document.querySelectorAll(".boton-paquetes-seleccionado");
botonPaqueteSeleccionado?.forEach((btn) => {
    btn.addEventListener("click", () => {
        const plan = btn.closest(".carta")?.querySelector(".titulo-carta")?.textContent?.trim();
        if (plan === "Básico") {
            const plam_nombre = "basico";
            window.location.href = "formulario.html?plan=" + encodeURIComponent(plam_nombre);
        } else if (plan === "Pro") {
            const plam_nombre = "pro";
            window.location.href = "formulario.html?plan=" + encodeURIComponent(plam_nombre);
        } else if (plan === "Master") {
            const plam_nombre = "master";
            window.location.href = "formulario.html?plan=" + encodeURIComponent(plam_nombre);
        }
    }
    );
});

// si ya hay sesion abierta, "Iniciar sesión" pasa a ser "Regresar" a la cuenta
// (la raiz del proyecto se saca de la ruta de este script, sirve en index.html y en pages/)
const raiz = new URL("../", document.currentScript.src);

async function revisarSesion() {
    let datos;
    try {
        const respuesta = await fetch(new URL("api/auth.php", raiz), { credentials: "same-origin" });
        if (!respuesta.ok) return; // 401 = no hay sesion, todo se queda igual
        datos = await respuesta.json();
    } catch {
        return;
    }
    if (!datos.autenticado) return;

    const destino = new URL(datos.usuario.rol === "admin" ? "pages/admin/index.html" : "pages/main.html", raiz);

    // si abre el login con la sesion abierta, lo regresa directo
    if (location.pathname.endsWith("/iniciar-sesion.html")) {
        location.replace(destino);
        return;
    }

    document.querySelectorAll('a[href$="iniciar-sesion.html"]').forEach((enlace) => {
        enlace.href = destino;
        enlace.textContent = enlace.classList.contains("button") ? "Regresar" : `Regresar a tu cuenta (${datos.usuario.nombre})`;
        enlace.setAttribute("aria-label", `Regresar a tu cuenta, ${datos.usuario.nombre}`);
    });

    // y en el menu de arriba, en todas las paginas publicas
    const lista = document.querySelector(".header__list");
    if (lista) {
        const item = document.createElement("li");
        item.className = "header__item";
        const enlace = document.createElement("a");
        enlace.className = "header__link header__link--cuenta";
        enlace.href = destino;
        enlace.textContent = "Regresar";
        enlace.setAttribute("aria-label", `Regresar a tu cuenta, ${datos.usuario.nombre}`);
        item.append(enlace);
        lista.append(item);
    }
}
revisarSesion();
