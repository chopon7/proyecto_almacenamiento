const header = document.querySelector(".header");
const burger = document.querySelector(".header__burger");
const nav = document.querySelector(".header__nav");

const modo = document.querySelector(".header__theme")

function setMenu(open) {
    header.classList.toggle("header--open", open);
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

burger.addEventListener("click", () => {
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
