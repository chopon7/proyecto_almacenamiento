const TEMA = "tema";


function leerTema() {
    return localStorage.getItem(TEMA) || "oscuro";
}

function aplicarTema(tema_seleccionado) {
    let claro = tema_seleccionado === "claro";
    if (tema_seleccionado === "sistema") {
        claro = window.matchMedia("(prefers-color-scheme: light)").matches;
    }
    document.documentElement.classList.toggle("claro", claro)

}

function guardarTema(tema_seleccionado) {
    localStorage.setItem(TEMA, tema_seleccionado);
    aplicarTema(tema_seleccionado);
}

aplicarTema(leerTema());