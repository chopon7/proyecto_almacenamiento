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

// CONEXIÓN CON LOS ELEMENTOS VISUALES DE LA PÁGINA 
const URL_API = "../api/usuarios.php";
const marco = document.querySelector(".archivos"); // Zona donde se dibujan los archivos
const estado = document.querySelector(".estado"); // Texto que muestra cuántos archivos hay o si están cargando
const estadoVacio = document.querySelector(".estado-vacio"); // Aviso cuando no hay resultados
const botonTema = document.querySelector(".header__theme"); // Botón para cambiar entre modo claro y oscuro
const inputBusqueda = document.querySelector("#buscador-archivos"); // Caja de texto del buscador
const botonBuscar = document.querySelector(".header__barra-boton"); // Botón de la lupa
const botonCuenta = document.querySelector(".header__cuenta-boton"); // Botón del perfil de usuario
const menuCuenta = document.querySelector(".header__cuenta-opciones"); // Menú desplegable de la cuenta

// Elementos del menú lateral y la ruta superior
const botonesVistaSidebar = document.querySelectorAll(".sidebar__enlace[data-vista]"); // Botones de la barra izquierda
const tituloPrincipal = document.querySelector(".main__titulo"); // Título grande de la sección actual
const listaBreadcrumb = document.querySelector(".breadcrumb__lista"); // Ruta de navegación superior

// Botones de filtros, orden y vista
const botonesFiltro = document.querySelectorAll(".filtro-btn[data-tipo]"); // Botones para filtrar por tipo
const selectOrden = document.querySelector("#ordenar-por"); // Selector para ordenar (A-Z, fecha, etc.)
const botonesModoVista = document.querySelectorAll(".botones__vista .boton-icono[data-vista-modo]"); // Botones de cuadrícula o lista
const botonesLimpiar = document.querySelectorAll(".boton-limpiar"); // Botones para borrar los filtros

// Nombres usados para guardar datos en la memoria del navegador
const CLAVE_TEMA = "tema";
const CLAVE_VISTA_MODO = "vista_modo";
const CLAVE_DESTACADOS = "archivos_destacados";
const CLAVE_PAPELERA = "archivos_papelera";
const CLAVE_BORRADOR_REGISTRO = "borrador_registro";
const CLAVE_BORRADOR_LOGIN = "borrador_login";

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
    const claveBorrador = esRegistro ? CLAVE_BORRADOR_REGISTRO : CLAVE_BORRADOR_LOGIN;

    // Guarda los campos no sensibles del formulario en localStorage
    function guardarBorrador() {
        const borrador = {
            correo: form.elements["correo"]?.value ?? "",
        };

        if (esRegistro) {
            const planSeleccionado = form.querySelector('input[name="plan"]:checked')?.value ?? "basico";
            borrador.nombre_usuario = form.elements["nombre_usuario"]?.value ?? "";
            borrador.plan = planSeleccionado;
            borrador.terminos_aceptados = Boolean(form.elements["terminos_aceptados"]?.checked);
        }

        guardarJSON(claveBorrador, borrador);
    }

    // Restaura los datos guardados si existen
    function restaurarBorrador() {
        const borrador = leerJSON(claveBorrador, null);
        const planEnUrl = new URLSearchParams(window.location.search).get("plan");

        if (borrador) {
            if (form.elements["correo"] && borrador.correo) {
                form.elements["correo"].value = borrador.correo;
            }
            if (esRegistro) {
                if (form.elements["nombre_usuario"] && borrador.nombre_usuario) {
                    form.elements["nombre_usuario"].value = borrador.nombre_usuario;
                }
                if (form.elements["terminos_aceptados"]) {
                    form.elements["terminos_aceptados"].checked = Boolean(borrador.terminos_aceptados);
                }
            }
        }

        // Prioridad del paquete: 1) parámetro ?plan= en la URL, 2) borrador guardado, 3) "basico"
        if (esRegistro) {
            const planElegido = esPlanValido(planEnUrl)
                ? planEnUrl
                : (borrador && esPlanValido(borrador.plan) ? borrador.plan : leerPaqueteSeleccionado());

            const radioObjetivo = form.querySelector(`input[name="plan"][value="${planElegido}"]`);
            if (radioObjetivo) {
                radioObjetivo.checked = true;
            }
        }
    }

    restaurarBorrador();

    // Quita la alerta roja y guarda el borrador en cuanto el usuario escribe
    form.addEventListener("input", (e) => {
        if (e.target.matches("input")) {
            limpiarError(e.target);
            guardarBorrador();
        }
    });

    // Guarda el borrador cuando cambia un radio button o checkbox
    form.addEventListener("change", (e) => {
        if (e.target.matches('input[type="radio"], input[type="checkbox"]')) {
            guardarBorrador();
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
            const plan = form.querySelector('input[name="plan"]:checked')?.value ?? "basico";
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

            // Si todo salió bien, borra el borrador guardado y redirige tras casi 1 segundo
            localStorage.removeItem(claveBorrador);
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

        localStorage.removeItem(claveBorrador);
        form.reset();
        const radioDefault = form.querySelector(`input[name="plan"][value="${leerPaqueteSeleccionado()}"]`);
        if (radioDefault) radioDefault.checked = true;
        limpiarErrores(form);
        mostrarMensaje(form, "");
        form.elements["nombre_usuario"].focus();
    });
}
