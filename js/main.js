// HERRAMIENTAS IMPORTADAS DE OTROS ARCHIVOS 
import {
    mostrarError,
    limpiarErrores,
    limpiarError,
    mostrarMensaje,
    ponerCargando
} from "./ui.js";

import {
    esNombreValido,
    esEmailValido,
    esContraseniaValida,
    esPlanValido,
    esTerminosAceptados
} from "./validators.js";

// BLOQUE 1: FORMULARIO DE REGISTRO E INICIO DE SESIÓN
const form = document.getElementById("formulario");

// lee el paquete que se eligio en ofertas-y-paquetes.html (formulario.html?plan=pro)
// si no viene ninguno, o viene uno que no existe, regresa "basico"
function leerPaqueteSeleccionado() {
    const plan = new URLSearchParams(window.location.search).get("plan");
    return esPlanValido(plan) ? plan : "basico";
}

// Este bloque solo se activa si estamos en una página que tiene el formulario de acceso
if (form) {
    // Detecta automáticamente si estamos registrando una cuenta nueva o iniciando sesión
    const esRegistro = Boolean(form.elements["nombre_usuario"]);

    // marca el radio del paquete que eligio
    if (esRegistro) {
        form.elements["plan"].value = leerPaqueteSeleccionado();
    }

    // Quita la alerta roja de un campo en cuanto el usuario empieza a corregir lo que escribió
    form.addEventListener("input", (e) => {
        if (e.target.matches("input")) {
            limpiarError(e.target);
        }
    });

    // Se ejecuta cuando el usuario presiona el botón de enviar el formulario
    form.addEventListener("submit", async (e) => {
        e.preventDefault(); // Evita que la página se recargue sola
        limpiarErrores(form); // Borra avisos de intentos anteriores
        mostrarMensaje(form, "");

        const correo = form.elements["correo"].value;
        const contrasenia = form.elements["contrasenia"].value;
        let hayError = false;

        // Revisa que el correo y la contraseña cumplan las reglas básicas
        if (!esEmailValido(correo)) {
            mostrarError(form, "correo", "Ingresa un correo electrónico válido.");
            hayError = true;
        }
        if (!esContraseniaValida(contrasenia)) {
            mostrarError(form, "contrasenia", "La contraseña debe tener al menos 8 caracteres.");
            hayError = true;
        }

        // Prepara el paquete de datos básicos que se enviarán al servidor
        const payload = {
            action: esRegistro ? "register" : "login",
            correo,
            contrasenia
        };

        // Si es un registro nuevo, revisa también el nombre, el plan y los términos
        if (esRegistro) {
            const nombre_usuario = form.elements["nombre_usuario"].value;
            const plan = form.elements["plan"].value;
            const terminos_aceptados = form.elements["terminos_aceptados"].checked;

            if (!esNombreValido(nombre_usuario)) {
                mostrarError(form, "nombre_usuario", "El nombre debe tener al menos 3 caracteres.");
                hayError = true;
            }
            if (!esPlanValido(plan)) {
                mostrarError(form, "plan", "Selecciona una modalidad válida.");
                hayError = true;
            }
            if (!esTerminosAceptados(terminos_aceptados)) {
                mostrarError(form, "terminos_aceptados", "Debes aceptar los términos y condiciones.");
                hayError = true;
            }

            // Agrega los datos extra al paquete
            payload.nombre_usuario = nombre_usuario;
            payload.plan = plan;
            payload.terminos_aceptados = terminos_aceptados;
        }

        // Si algún dato estuvo mal, detiene el proceso y no envía nada al servidor
        if (hayError) return;

        // Envía los datos al servidor para crear la cuenta o verificar el acceso
        const botonEnviar = form.querySelector('[type="submit"]');
        ponerCargando(botonEnviar, true, esRegistro ? "Creando cuenta…" : "Iniciando sesión…");
        try {
            const respuesta = await fetch("../api/auth.php", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            const data = await respuesta.json();

            // Si el servidor rechaza los datos (ej. contraseña incorrecta), muestra el error
            if (!respuesta.ok || !data.ok) {
                if (data.campo) {
                    mostrarError(form, data.campo, data.error);
                } else {
                    mostrarMensaje(form, data.error || "Ocurrió un error inesperado.", true);
                }
                ponerCargando(botonEnviar, false);
                return;
            }

            // Si todo salió bien, muestra un mensaje de éxito y redirige al usuario tras casi 1 segundo
            mostrarMensaje(form, data.mensaje, false);

            setTimeout(() => {
                if (esRegistro) {
                    window.location.href = "iniciar-sesion.html"; // Si se registró, lo manda a iniciar sesión
                } else {
                    if (data.usuario.rol === 'admin') {
                        window.location.href = "../pages/admin/index.html";
                    } else {
                        window.location.href = "../pages/main.html";
                    }
                }
            }, 800);

        } catch (error) {
            console.error(error);
            mostrarMensaje(form, "No se pudo conectar con el servidor.", true);
            ponerCargando(botonEnviar, false);
        }
    });

    // mostrar u ocultar la contraseña (checkbox del login)
    const verContrasenia = document.getElementById("mostrar_contrasenia");
    const campoContrasenia = form.elements["contrasenia"];
    verContrasenia?.addEventListener("change", () => {
        campoContrasenia.type = verContrasenia.checked ? "text" : "password";
    });
    // al enviar se vuelve a ocultar, para que el navegador la guarde como contraseña
    form.addEventListener("submit", () => {
        if (verContrasenia) {
            verContrasenia.checked = false;
            campoContrasenia.type = "password";
        }
    });


    // pide confirmacion antes de borrar lo escrito (solo existe en registro)
    const botonLimpiar = document.getElementById("limpiar-formulario");
    botonLimpiar?.addEventListener("click", async () => {
        const hayAlgo = [...form.elements].some((c) =>
            (c.type === "text" || c.type === "email" || c.type === "password") && c.value !== "" ||
            c.type === "checkbox" && c.checked
        );

        // si no hay nada escrito no tiene caso preguntar
        if (hayAlgo) {
            const { isConfirmed } = await Swal.fire({
                title: "¿Limpiar el formulario?",
                text: "Se borrará todo lo que escribiste.",
                icon: "warning",
                showCancelButton: true,
                confirmButtonText: "Sí, limpiar",
                cancelButtonText: "Cancelar",
                reverseButtons: true,
                focusCancel: true,
                customClass: {
                    popup: "swal-tema",
                    confirmButton: "button button--peligro",
                    cancelButton: "button button--secondary",
                },
                buttonsStyling: false,
            });
            if (!isConfirmed) return;
        }

        form.reset();
        form.elements["plan"].value = leerPaqueteSeleccionado(); // el reset lo regresaba a basico
        limpiarErrores(form);
        mostrarMensaje(form, "");
        form.elements["nombre_usuario"].focus();
    });
}
