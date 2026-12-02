export function mostrarError(form, nombre, mensaje) {
    const span = form.querySelector(`[data-error-para="${nombre}"]`);

    if (span) {
        span.textContent = mensaje;
    }

    form.elements[nombre]?.classList.add("invalido");
}

export function mostrarErroresNativos(form) {
    const invalidos = [...form.elements].filter((campo) => !campo.checkValidity());

    invalidos.forEach((campo) => {
        mostrarError(form, campo.name, campo.validationMessage);
    });

    invalidos[0]?.focus();
}

export function limpiarErrores(form) {
    form.querySelectorAll("[data-error-para]").forEach((span) => {
        span.textContent = "";
    });
    form.querySelectorAll(".invalido").forEach((campo) => {
        campo.classList.remove("invalido");
    });
}

export function limpiarError(campo) {
    campo.classList.remove("invalido");

    const grupo = campo.closest(".formulario__grupo");
    if (!grupo) return;

    const span = grupo.querySelector(".error-campo");
    if (span) {
        span.textContent = "";
    }
}

export function mostrarMensaje(form, texto, esError = false) {
    const parrafo = form.querySelector(".mensaje");
    if (!parrafo) return;

    parrafo.textContent = texto;
    parrafo.classList.remove("error", "exito");
    if (texto !== "") {
        parrafo.classList.add(esError ? "error" : "exito");
    }
}


// boton en "cargando" mientras espera al servidor: no se puede pulsar dos veces,
// gira el circulo de .button--cargando y cambia el texto ("Guardando…")
export function ponerCargando(boton, cargando, texto = "Cargando…") {
    if (!boton) return;
    if (cargando) {
        boton.dataset.textoOriginal = boton.textContent;
        boton.textContent = texto;
    } else if (boton.dataset.textoOriginal) {
        boton.textContent = boton.dataset.textoOriginal;
    }
    boton.disabled = cargando;
    boton.classList.toggle("button--cargando", cargando);
    boton.setAttribute("aria-busy", String(cargando));
}
