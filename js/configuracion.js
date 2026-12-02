// Configuracion de la cuenta (configuracion.html)

import { iniciarApp, pedir, API_CUENTA, SWAL_TEMA } from "./comun-app.js";
import { ponerCargando, mostrarMensaje } from "./ui.js";
import { esNombreValido, esEmailValido, esContraseniaValida } from "./validators.js";

let cuenta = null;
const resumen = (id, texto) => (document.getElementById(`resumen-${id}`).textContent = texto);

// guarda en el navegador cosas que no van a la base de datos (foto, interruptores), una por usuario
const claveLocal = (nombre) => `cuenta_${cuenta.id}_${nombre}`;

// ---- header de esta pagina: menu de cuenta y tema ----
const botonCuenta = document.querySelector(".header__cuenta-boton");
const menuCuenta = document.querySelector(".header__cuenta-opciones");
botonCuenta.addEventListener("click", (e) => {
    e.stopPropagation();
    const abierto = menuCuenta.classList.toggle("header__cuenta-opciones--abierto");
    botonCuenta.setAttribute("aria-expanded", String(abierto));
});
document.addEventListener("click", (e) => {
    if (!e.target.closest(".header__cuenta")) {
        menuCuenta.classList.remove("header__cuenta-opciones--abierto");
        botonCuenta.setAttribute("aria-expanded", "false");
    }
});

const botonTema = document.querySelector(".header__theme");
botonTema.addEventListener("click", () => {
    cambiarTema(document.documentElement.classList.contains("claro") ? "oscuro" : "claro");
});

// el buscador del header lleva a Mi unidad con lo que se escribio
const buscador = document.getElementById("buscador-archivos");
function irABuscar() {
    const texto = buscador.value.trim();
    location.href = texto ? `main.html?buscar=${encodeURIComponent(texto)}` : "main.html";
}
buscador.addEventListener("keydown", (e) => e.key === "Enter" && irABuscar());
document.querySelector(".header__barra--boton").addEventListener("click", irABuscar);

// ---- acordeon: un solo codigo para todas las opciones ----
function cerrarPanel(boton) {
    const panel = document.getElementById(boton.getAttribute("aria-controls"));
    boton.setAttribute("aria-expanded", "false");
    panel.hidden = true;
    const form = panel.querySelector("form");
    if (form) {
        form.reset();
        form.querySelectorAll(".invalido").forEach((c) => c.classList.remove("invalido"));
        mostrarMensaje(form, "");
    }
    if (panel.id === "panel-contrasenia") irAPaso(1);
    if (panel.id === "panel-eliminar") botonEliminar.disabled = true;
    if (panel.id === "panel-foto") vistaPrevia.src = localStorage.getItem(claveLocal("foto")) || fotoDefault;
    if (panel.id === "panel-tema") marcarTemaActual();
    if (panel.id === "panel-verificacion" || panel.id === "panel-seguridad") cargarInterruptores();
}

document.querySelector(".ajustes").addEventListener("click", (e) => {
    const boton = e.target.closest(".ajuste__boton");
    if (boton) {
        const abrir = boton.getAttribute("aria-expanded") !== "true";
        // solo un panel abierto a la vez
        document.querySelectorAll('.ajuste__boton[aria-expanded="true"]').forEach(cerrarPanel);
        if (abrir) {
            boton.setAttribute("aria-expanded", "true");
            const panel = document.getElementById(boton.getAttribute("aria-controls"));
            panel.hidden = false;
            if (panel.id === "panel-nombre") panel.querySelector("input").value = cuenta.nombre_usuario;
            panel.querySelector("input:not([type=hidden]), select, textarea, .button")?.focus();
        }
        return;
    }
    // cancelar / cerrar: limpia, cierra y regresa el foco al boton de la opcion
    if (e.target.closest(".ajuste__cancelar")) {
        const botonOpcion = document.getElementById(e.target.closest(".ajuste__panel").getAttribute("aria-labelledby"));
        cerrarPanel(botonOpcion);
        botonOpcion.focus();
    }
});

// marca el campo con error y dice como corregirlo
function error(form, campo, texto) {
    if (campo) {
        campo.classList.add("invalido");
        campo.focus();
    }
    mostrarMensaje(form, texto, true);
}

// guardar en la api con el boton en cargando
async function guardar(form, datos, textoExito) {
    const boton = form.querySelector('[type="submit"]');
    ponerCargando(boton, true, "Guardando…");
    try {
        cuenta = await pedir(API_CUENTA, { method: "PUT", body: datos });
        mostrarMensaje(form, textoExito, false);
        pintarResumenes();
        return true;
    } catch (err) {
        // en el form de contraseña la actual se llama "actual"
        const campo = err.campo === "contrasenia" && form.elements.actual ? "actual" : err.campo;
        error(form, campo && form.elements[campo], err.message);
        return false;
    } finally {
        ponerCargando(boton, false);
    }
}

// ---- nombre ----
const formNombre = document.getElementById("form-nombre");
formNombre.addEventListener("submit", (e) => {
    e.preventDefault();
    const campo = formNombre.elements.nombre_usuario;
    const nombre = campo.value.trim();
    if (!esNombreValido(nombre) || nombre.length > 50) return error(formNombre, campo, "El nombre debe tener entre 3 y 50 caracteres.");
    if (nombre === cuenta.nombre_usuario) return error(formNombre, campo, "Es el mismo nombre que ya tienes.");
    guardar(formNombre, { nombre_usuario: nombre }, "Nombre guardado.");
});

// ---- correo ----
const formCorreo = document.getElementById("form-correo");
formCorreo.addEventListener("submit", (e) => {
    e.preventDefault();
    const c = formCorreo.elements;
    const correo = c.correo.value.trim();
    if (!esEmailValido(correo)) return error(formCorreo, c.correo, "Escribe un correo válido, por ejemplo nombre@correo.com.");
    if (correo === cuenta.correo) return error(formCorreo, c.correo, "Es el mismo correo que ya tienes.");
    if (!c.contrasenia.value) return error(formCorreo, c.contrasenia, "Escribe tu contraseña actual para confirmar el cambio.");
    guardar(formCorreo, { correo, contrasenia: c.contrasenia.value }, "Correo guardado.").then((ok) => ok && (c.contrasenia.value = ""));
});

// ---- contraseña en 2 pasos ----
const formContrasenia = document.getElementById("form-contrasenia");
function irAPaso(paso) {
    formContrasenia.dataset.paso = String(paso);
    formContrasenia.querySelector('.ajuste__paso[data-paso="1"]').hidden = paso !== 1;
    formContrasenia.querySelector('.ajuste__paso[data-paso="2"]').hidden = paso !== 2;
    formContrasenia.querySelector('[type="submit"]').textContent = paso === 1 ? "Continuar" : "Guardar";
}

formContrasenia.addEventListener("submit", async (e) => {
    e.preventDefault();
    const c = formContrasenia.elements;
    const boton = formContrasenia.querySelector('[type="submit"]');
    mostrarMensaje(formContrasenia, "");

    if (formContrasenia.dataset.paso === "1") {
        if (!c.actual.value) return error(formContrasenia, c.actual, "Escribe tu contraseña actual.");
        ponerCargando(boton, true, "Revisando…");
        try {
            await pedir(`${API_CUENTA}?accion=verificar`, { method: "POST", body: { contrasenia: c.actual.value } });
            ponerCargando(boton, false);
            irAPaso(2);
            c.nueva.focus();
        } catch (err) {
            ponerCargando(boton, false);
            error(formContrasenia, c.actual, err.message);
        }
        return;
    }

    if (!esContraseniaValida(c.nueva.value)) return error(formContrasenia, c.nueva, "La nueva contraseña debe tener al menos 8 caracteres.");
    if (c.nueva.value !== c.repetir.value) return error(formContrasenia, c.repetir, "Las dos contraseñas nuevas no coinciden. Escríbelas igual.");
    if (c.nueva.value === c.actual.value) return error(formContrasenia, c.nueva, "La nueva contraseña debe ser distinta a la actual.");

    const ok = await guardar(formContrasenia, { contrasenia: c.actual.value, nueva: c.nueva.value }, "Contraseña cambiada.");
    if (ok) {
        formContrasenia.reset();
        irAPaso(1);
        mostrarMensaje(formContrasenia, "Contraseña cambiada. Úsala la próxima vez que inicies sesión.", false);
    }
});

// ---- foto (solo en este navegador) ----
const formFoto = document.getElementById("form-foto");
const vistaPrevia = document.getElementById("vista-previa-foto");
const fotoDefault = vistaPrevia.getAttribute("src");
let fotoNueva = null;

formFoto.elements.foto.addEventListener("change", () => {
    const archivo = formFoto.elements.foto.files[0];
    fotoNueva = null;
    mostrarMensaje(formFoto, "");
    formFoto.elements.foto.classList.remove("invalido");
    if (!archivo) return;
    if (!/^image\/(png|jpeg|webp)$/.test(archivo.type)) return error(formFoto, formFoto.elements.foto, "Elige una imagen JPG, PNG o WebP.");
    if (archivo.size > 2 * 1024 * 1024) return error(formFoto, formFoto.elements.foto, "La imagen pesa más de 2 MB. Elige una más ligera.");
    const lector = new FileReader();
    lector.onload = () => {
        fotoNueva = lector.result;
        vistaPrevia.src = fotoNueva;
        mostrarMensaje(formFoto, "Así se verá. Pulsa Guardar para quedártela.", false);
    };
    lector.readAsDataURL(archivo);
});

formFoto.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!fotoNueva) return error(formFoto, formFoto.elements.foto, "Primero elige una imagen.");
    try {
        localStorage.setItem(claveLocal("foto"), fotoNueva);
    } catch {
        return error(formFoto, formFoto.elements.foto, "No hay espacio en el navegador para esa imagen. Prueba con una más ligera.");
    }
    fotoNueva = null;
    formFoto.elements.foto.value = "";
    mostrarMensaje(formFoto, "Foto guardada.", false);
    pintarResumenes();
});

// ---- tema ----
const formTema = document.getElementById("form-tema");
const NOMBRES_TEMA = { oscuro: "Oscuro", claro: "Claro", sistema: "Igual que mi sistema" };

function marcarTemaActual() {
    const tema = localStorage.getItem("tema") || "oscuro";
    formTema.elements.tema.value = tema;
    resumen("tema", NOMBRES_TEMA[tema] ?? "Oscuro");
    const esClaro = document.documentElement.classList.contains("claro");
    botonTema.setAttribute("aria-label", esClaro ? "Cambiar a tema oscuro" : "Cambiar a tema claro");
}

// guardarTema() viene de tema.js; se aplica al instante
function cambiarTema(tema) {
    guardarTema(tema);
    marcarTemaActual();
}
formTema.addEventListener("change", () => {
    cambiarTema(formTema.elements.tema.value);
    mostrarMensaje(formTema, `Tema cambiado a: ${NOMBRES_TEMA[formTema.elements.tema.value]}.`, false);
});
// si el tema es "sistema" y el sistema cambia, lo sigue
matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
    if (localStorage.getItem("tema") === "sistema") cambiarTema("sistema");
});

// ---- verificacion y seguridad (solo en este navegador) ----
const formVerificacion = document.getElementById("form-verificacion");
const formSeguridad = document.getElementById("form-seguridad");
const INTERRUPTORES = [
    [formVerificacion, "dos_pasos"],
    [formSeguridad, "cifrado_extra"],
    [formSeguridad, "aviso_acceso"],
];

function cargarInterruptores() {
    INTERRUPTORES.forEach(([form, nombre]) => {
        form.elements[nombre].checked = localStorage.getItem(claveLocal(nombre)) === "1";
    });
    // el cifrado extra solo existe en Pro y Master
    const cifrado = formSeguridad.elements.cifrado_extra;
    cifrado.disabled = cuenta.plan === "basico";
    if (cifrado.disabled) cifrado.checked = false;
}

function guardarInterruptores(form) {
    INTERRUPTORES.filter(([f]) => f === form).forEach(([, nombre]) => {
        localStorage.setItem(claveLocal(nombre), form.elements[nombre].checked ? "1" : "0");
    });
    mostrarMensaje(form, "Cambios guardados.", false);
    pintarResumenes();
}
formVerificacion.addEventListener("submit", (e) => {
    e.preventDefault();
    guardarInterruptores(formVerificacion);
});
formSeguridad.addEventListener("submit", (e) => {
    e.preventDefault();
    guardarInterruptores(formSeguridad);
});

// ---- descargar mis datos (.json hecho en el navegador) ----
const botonDescargar = document.getElementById("descargar-datos");
botonDescargar.addEventListener("click", async () => {
    const panel = document.getElementById("panel-descargar");
    const mensaje = panel.querySelector(".mensaje");
    ponerCargando(botonDescargar, true, "Preparando…");
    try {
        const [datos, archivos] = await Promise.all([pedir(API_CUENTA), pedir("../api/archivos.php")]);
        const json = JSON.stringify({ cuenta: datos, archivos, descargado: new Date().toISOString() }, null, 2);
        const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        const enlace = Object.assign(document.createElement("a"), { href: url, download: `temu-drive-${datos.nombre_usuario}.json` });
        document.body.append(enlace);
        enlace.click();
        enlace.remove();
        URL.revokeObjectURL(url);
        mensaje.textContent = "Listo: revisa tu carpeta de descargas.";
        mensaje.className = "mensaje exito";
    } catch (err) {
        mensaje.textContent = `No se pudo descargar. ${err.message}`;
        mensaje.className = "mensaje error";
    } finally {
        ponerCargando(botonDescargar, false);
    }
});

// ---- eliminar cuenta ----
const formEliminar = document.getElementById("form-eliminar");
const botonEliminar = formEliminar.querySelector('[type="submit"]');

// el boton solo se activa cuando lo escrito es igual al nombre
formEliminar.elements.confirmar.addEventListener("input", () => {
    botonEliminar.disabled = formEliminar.elements.confirmar.value.trim() !== cuenta.nombre_usuario;
});

formEliminar.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (botonEliminar.disabled) return;

    // ultima confirmacion con la contraseña
    const { isConfirmed } = await Swal.fire({
        ...SWAL_TEMA,
        customClass: { ...SWAL_TEMA.customClass, confirmButton: "button button--peligro" },
        title: "¿Eliminar tu cuenta para siempre?",
        text: "Se borrarán tu cuenta y todos tus archivos. Escribe tu contraseña para confirmar.",
        icon: "warning",
        input: "password",
        inputLabel: "Tu contraseña",
        inputAttributes: { autocomplete: "current-password" },
        showCancelButton: true,
        confirmButtonText: "Eliminar para siempre",
        cancelButtonText: "Cancelar",
        reverseButtons: true,
        focusCancel: true,
        showLoaderOnConfirm: true,
        allowOutsideClick: () => !Swal.isLoading(),
        preConfirm: async (contrasenia) => {
            if (!contrasenia) {
                Swal.showValidationMessage("Escribe tu contraseña.");
                return false;
            }
            try {
                await pedir(API_CUENTA, { method: "DELETE", body: { contrasenia } });
                return true;
            } catch (err) {
                Swal.showValidationMessage(err.message);
                return false;
            }
        },
    });
    if (!isConfirmed) return;

    // borra lo de este usuario del navegador y sale
    Object.keys(localStorage).filter((k) => k.startsWith(`cuenta_${cuenta.id}_`)).forEach((k) => localStorage.removeItem(k));
    await Swal.fire({ ...SWAL_TEMA, icon: "success", title: "Tu cuenta se eliminó", text: "Gracias por usar Temu Drive.", timer: 2500, showConfirmButton: false });
    location.replace("../index.html");
});

// ---- resumenes de cada opcion ----
function pintarResumenes() {
    resumen("nombre", cuenta.nombre_usuario);
    resumen("correo", cuenta.correo);
    resumen("paquete", `${cuenta.plan_nombre} · ${cuenta.limite_gb} GB`);
    document.getElementById("plan-actual").textContent = `${cuenta.plan_nombre} (${cuenta.limite_gb} GB)`;
    const foto = localStorage.getItem(claveLocal("foto"));
    resumen("foto", foto ? "Con foto" : "Sin foto");
    vistaPrevia.src = foto || fotoDefault;
    resumen("verificacion", localStorage.getItem(claveLocal("dos_pasos")) === "1" ? "Activada" : "Desactivada");
    const extras = ["cifrado_extra", "aviso_acceso"].filter((n) => localStorage.getItem(claveLocal(n)) === "1").length;
    resumen("seguridad", extras ? `${extras} de 2 activadas` : "Ninguna activada");
    marcarTemaActual();
}

// ---- arranque ----
cuenta = await iniciarApp();
if (cuenta) {
    pintarResumenes();
    cargarInterruptores();
}
