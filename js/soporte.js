// Soporte: buscador de ayuda, "Ver guías" y el formulario de solicitud

import { ponerCargando } from "./ui.js";
import { esEmailValido } from "./validators.js";

const formBuscar = document.getElementById("form-buscar");
const inputBuscar = document.getElementById("buscador");
const resultado = document.getElementById("resultado-busqueda");
const tarjetas = [...document.querySelectorAll(".category-card")];
const preguntas = [...document.querySelectorAll(".faq-item")];

const formTicket = document.getElementById("form-ticket");
const mensajeTicket = formTicket.querySelector(".mensaje");

// sin acentos y en minusculas, para que "recuperacion" encuentre "Recuperación"
const limpiar = (texto) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// buscador
function buscar() {
    const texto = limpiar(inputBuscar.value);
    let encontrados = 0;

    [...tarjetas, ...preguntas].forEach((el) => {
        const coincide = texto === "" || limpiar(el.textContent).includes(texto);
        el.hidden = !coincide;
        if (coincide) encontrados++;
    });
    // abre las preguntas que coinciden para ver la respuesta sin mas clics
    preguntas.forEach((p) => (p.open = texto !== "" && !p.hidden));

    resultado.classList.remove("error", "exito");
    if (texto === "") {
        resultado.textContent = "";
    } else if (encontrados === 0) {
        resultado.textContent = `No encontramos nada sobre "${inputBuscar.value.trim()}". Prueba con otra palabra o escríbenos en el formulario de abajo.`;
        resultado.classList.add("error");
    } else {
        resultado.textContent = encontrados === 1 ? "1 resultado." : `${encontrados} resultados.`;
    }
}

let espera;
inputBuscar.addEventListener("input", () => {
    clearTimeout(espera);
    espera = setTimeout(buscar, 250);
});
formBuscar.addEventListener("submit", (e) => {
    e.preventDefault();
    buscar();
});

// "Ver guías": abre la pregunta de esa categoria
function abrirPregunta(id) {
    const pregunta = document.getElementById(id);
    if (!pregunta?.classList.contains("faq-item")) return;
    inputBuscar.value = "";
    buscar();
    pregunta.open = true;
    pregunta.classList.add("faq-item--destacada");
    setTimeout(() => pregunta.classList.remove("faq-item--destacada"), 2000);
    pregunta.querySelector("summary").focus();
}
document.querySelectorAll(".category-card__link").forEach((enlace) => {
    enlace.addEventListener("click", () => abrirPregunta(enlace.hash.slice(1)));
});
if (location.hash) abrirPregunta(location.hash.slice(1));

// formulario de solicitud
function marcarError(campo, texto) {
    campo.classList.add("invalido");
    campo.setAttribute("aria-invalid", "true");
    mensajeTicket.textContent = texto;
    mensajeTicket.className = "mensaje error";
    campo.focus();
}

formTicket.addEventListener("input", (e) => {
    e.target.classList.remove("invalido");
    e.target.removeAttribute("aria-invalid");
});

formTicket.addEventListener("submit", async (e) => {
    e.preventDefault();
    const c = formTicket.elements;
    formTicket.querySelectorAll(".invalido").forEach((x) => x.classList.remove("invalido"));
    mensajeTicket.textContent = "";
    mensajeTicket.className = "mensaje";

    // cada error dice que corregir
    if (!c.categoria.value) return marcarError(c.categoria, "Elige la categoría de tu problema.");
    if (!esEmailValido(c.correo.value.trim())) return marcarError(c.correo, "Escribe un correo válido, por ejemplo nombre@correo.com.");
    if (c.asunto.value.trim().length < 3) return marcarError(c.asunto, "El asunto debe tener al menos 3 caracteres.");
    if (c.descripcion.value.trim().length < 10) return marcarError(c.descripcion, "Describe el problema con al menos 10 caracteres.");
    const captura = c.captura.files[0];
    if (captura && !captura.type.startsWith("image/")) return marcarError(c.captura, "La captura debe ser una imagen (PNG, JPG, WebP o GIF).");
    if (captura && captura.size > 2 * 1024 * 1024) return marcarError(c.captura, "La captura pesa más de 2 MB. Elige una más ligera.");

    const boton = formTicket.querySelector('[type="submit"]');
    ponerCargando(boton, true, "Enviando…");
    mensajeTicket.textContent = "Enviando tu solicitud…";

    try {
        const respuesta = await fetch("../api/soporte.php", { method: "POST", body: new FormData(formTicket) });
        const datos = await respuesta.json().catch(() => ({}));
        if (!respuesta.ok) {
            const campo = datos.campo && c[datos.campo];
            if (campo) return marcarError(campo, datos.error);
            throw new Error(datos.error || "El servidor no respondió bien.");
        }
        formTicket.reset();
        mensajeTicket.textContent = `${datos.mensaje} Te responderemos al correo que escribiste.`;
        mensajeTicket.className = "mensaje exito";
    } catch (error) {
        mensajeTicket.textContent = `No se pudo enviar: ${error.message} Revisa tu conexión e intenta otra vez.`;
        mensajeTicket.className = "mensaje error";
    } finally {
        ponerCargando(boton, false);
    }
});
