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

// --- FUNCIONES PARA GUARDAR Y LEER PREFERENCIAS EN EL NAVEGADOR ---
function leerJSON(clave, valorPorDefecto) {
    try {
        const valorGuardado = localStorage.getItem(clave);
        return valorGuardado ? JSON.parse(valorGuardado) : valorPorDefecto;
    } catch {
        return valorPorDefecto;
    }
}

function guardarJSON(clave, valor) {
    localStorage.setItem(clave, JSON.stringify(valor));
}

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

    const selectMetodoPago = form.elements["metodo_pago"];
    const labelDatoFiscal = document.getElementById("label-dato_fiscal");
    const inputDatoFiscal = form.elements["dato_fiscal"];

    // Actualiza la etiqueta y el ejemplo del campo de pago según el método elegido
    function actualizarEtiquetaPago() {
        if (!selectMetodoPago || !labelDatoFiscal || !inputDatoFiscal) return;
        const textos = {
            tarjeta:       ["Número de tarjeta", "4532-8910-4421-8891"],
            transferencia: ["Cuenta CLABE", "002180123456789013"],
            paypal:        ["Correo de PayPal", "pagos@correo.com"],
        };
        const [etiqueta, ejemplo] = textos[selectMetodoPago.value] ?? textos.tarjeta;
        labelDatoFiscal.textContent = etiqueta;
        inputDatoFiscal.placeholder = ejemplo;
    }

    // Guarda los campos no sensibles del formulario en localStorage (nunca contraseña ni dato_fiscal)
    function guardarBorrador() {
        const borrador = {
            correo: form.elements["correo"]?.value ?? "",
        };

        if (esRegistro) {
            const planSeleccionado = form.querySelector('input[name="plan"]:checked')?.value ?? "basico";
            borrador.nombre_usuario = form.elements["nombre_usuario"]?.value ?? "";
            borrador.plan = planSeleccionado;
            borrador.metodo_pago = form.elements["metodo_pago"]?.value ?? "tarjeta";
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
                if (form.elements["metodo_pago"] && borrador.metodo_pago) {
                    form.elements["metodo_pago"].value = borrador.metodo_pago;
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
            actualizarEtiquetaPago();
        }
    }

    restaurarBorrador();

    // Quita la alerta roja y guarda el borrador en cuanto el usuario escribe
    form.addEventListener("input", (e) => {
        if (e.target.matches("input, select")) {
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

    // Cambia la etiqueta del dato fiscal cuando el usuario cambia el método de pago
    selectMetodoPago?.addEventListener("change", () => {
        actualizarEtiquetaPago();
        if (inputDatoFiscal) limpiarError(inputDatoFiscal);
        guardarBorrador();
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
        if (!esContraseniaValida(contrasenia) || contrasenia.length > 72) {
            mostrarError(form, "contrasenia", "La contraseña debe tener entre 8 y 72 caracteres.");
            hayError = true;
        }

        // Prepara el paquete de datos básicos que se enviarán al servidor
        const payload = {
            action: esRegistro ? "register" : "login",
            correo,
            contrasenia
        };

        // Si es un registro nuevo, revisa también el nombre, plan, pago y términos
        if (esRegistro) {
            const nombre_usuario = form.elements["nombre_usuario"].value;
            const plan = form.querySelector('input[name="plan"]:checked')?.value ?? "basico";
            const metodo_pago = form.elements["metodo_pago"]?.value ?? "tarjeta";
            const dato_fiscal = (form.elements["dato_fiscal"]?.value ?? "").trim();
            const terminos_aceptados = form.elements["terminos_aceptados"].checked;

            if (!esNombreValido(nombre_usuario)) {
                mostrarError(form, "nombre_usuario", "El nombre debe tener al menos 3 caracteres.");
                hayError = true;
            }
            if (!esPlanValido(plan)) {
                mostrarError(form, "plan", "Selecciona una modalidad válida.");
                hayError = true;
            }
            if (!["tarjeta", "transferencia", "paypal"].includes(metodo_pago)) {
                mostrarError(form, "metodo_pago", "Selecciona un método de pago válido.");
                hayError = true;
            }
            if (dato_fiscal.length < 8 || dato_fiscal.length > 100) {
                mostrarError(form, "dato_fiscal", "Ingresa un dato válido (entre 8 y 100 caracteres).");
                hayError = true;
            }
            if (!esTerminosAceptados(terminos_aceptados)) {
                mostrarError(form, "terminos_aceptados", "Debes aceptar los términos y condiciones.");
                hayError = true;
            }

            // Agrega los datos extra al paquete
            payload.nombre_usuario = nombre_usuario;
            payload.plan = plan;
            payload.metodo_pago = metodo_pago;
            payload.dato_fiscal = dato_fiscal;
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
                    if (data.usuario.rol === "admin") {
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

    // mostrar u ocultar la contraseña (checkbox del login/registro)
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
            ((c.type === "text" || c.type === "email" || c.type === "password") && c.value !== "") ||
            (c.type === "checkbox" && c.checked)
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
        actualizarEtiquetaPago();
        limpiarErrores(form);
        mostrarMensaje(form, "");
        form.elements["nombre_usuario"].focus();
    });

    // BLOQUE 2: GESTIÓN Y VISUALIZACIÓN DE ARCHIVOS
    // Relación entre el tipo de archivo y la imagen de su ícono
    const ICONOS = {
        documento: "Icono_Documento_Texto.webp",
        audio: "Icono_Audio.webp",
        video: "Icono_Video.webp",
        imagen: "Icono_Imagen.webp",
        datos: "Icono_Datos.webp",
        comprimido: "Icono_Comprimidos-Empaquetados.webp",
    };

    // Nombres de las secciones para mostrarlos en pantalla
    const TITULOS_VISTA = {
        "mi-unidad": "Mi unidad",
        "recientes": "Recientes",
        "destacados": "Destacados",
        "compartidos": "Compartidos conmigo",
        "papelera": "Papelera",
    };

    // Variables que guardan el estado actual de la pantalla
    let todosLosArchivos = []; // Lista completa de archivos cargados
    let vistaActual = "mi-unidad"; // Sección activa en el menú lateral
    let tipoFiltro = "todos"; // Tipo de archivo filtrado
    let criterioOrden = "nombre-asc"; // Orden elegido (A-Z por defecto)
    let textoBusqueda = ""; // Texto escrito en el buscador
    let modoVista = leerJSON(CLAVE_VISTA_MODO, "cuadricula"); // Vista en cuadrícula o en lista

    // Listas guardadas en el navegador con los IDs de archivos marcados como favoritos o borrados
    let destacadosIds = new Set(leerJSON(CLAVE_DESTACADOS, []));
    let papeleraIds = new Set(leerJSON(CLAVE_PAPELERA, []));

    // MODO CLARO / OSCURO
    function sincronizarAriaTema() {
        const esClaro = document.documentElement.classList.contains("claro");
        botonTema?.setAttribute("aria-expanded", String(esClaro));
    }

    // Aplica el tema claro si el usuario lo había dejado seleccionado antes
    if (leerJSON(CLAVE_TEMA, "oscuro") === "claro") {
        document.documentElement.classList.add("claro");
    }
    sincronizarAriaTema();

    // Alterna entre modo claro y oscuro al hacer clic y guarda la preferencia
    botonTema?.addEventListener("click", () => {
        const esClaro = document.documentElement.classList.toggle("claro");
        guardarJSON(CLAVE_TEMA, esClaro ? "claro" : "oscuro");
        sincronizarAriaTema();
    });

    // MENÚ DESPLEGABLE DE LA CUENTA
    botonCuenta?.addEventListener("click", (e) => {
        e.stopPropagation();
        const abierto = menuCuenta?.classList.toggle("header__cuenta-opciones--abierto");
        botonCuenta.setAttribute("aria-expanded", String(Boolean(abierto)));
    });

    // Cierra el menú de cuenta si se hace clic fuera de él
    document.addEventListener("click", (e) => {
        if (!e.target.closest(".header__cuenta")) {
            menuCuenta?.classList.remove("header__cuenta-opciones--abierto");
            botonCuenta?.setAttribute("aria-expanded", "false");
        }
    });

    // FORMATO DE FECHAS Y ACTUALIZACIÓN VISUAL
    // Convierte la fecha a un texto fácil de leer (ej. "1 dic 2026")
    function formatearFecha(fechaISO) {
        return new Date(fechaISO + "T00:00").toLocaleDateString("es-MX", {
            day: "numeric",
            month: "short",
            year: "numeric",
        });
    }

    // Actualiza el texto de la ruta superior según la sección elegida
    function actualizarBreadcrumb() {
        if (!listaBreadcrumb) return;
        const etiqueta = TITULOS_VISTA[vistaActual] ?? "Mi unidad";
        listaBreadcrumb.innerHTML = `
        <li class="breadcrumb__item">
            <button class="breadcrumb__enlace breadcrumb__enlace--actual" type="button" data-ruta="/">
                ${etiqueta}
            </button>
        </li>
    `;
    }

    // Cambia el diseño entre cuadrícula y lista, resaltando el botón activo
    function aplicarModoVista() {
        const esLista = modoVista === "lista";
        marco?.classList.toggle("archivos--lista", esLista);

        botonesModoVista.forEach((btn) => {
            const activa = btn.dataset.vistaModo === modoVista;
            btn.classList.toggle("boton-icono--activo", activa);
        });
    }

    botonesModoVista.forEach((btn) => {
        btn.addEventListener("click", () => {
            modoVista = btn.dataset.vistaModo || "cuadricula";
            guardarJSON(CLAVE_VISTA_MODO, modoVista);
            aplicarModoVista();
        });
    });

    // BÚSQUEDA, MENÚ LATERAL Y FILTROS
    function ejecutarBusqueda() {
        textoBusqueda = (inputBusqueda?.value ?? "").trim().toLowerCase();
        renderizarArchivos();
    }

    inputBusqueda?.addEventListener("input", ejecutarBusqueda);
    botonBuscar?.addEventListener("click", ejecutarBusqueda);

    // Cambia de sección al hacer clic en los enlaces del menú lateral
    botonesVistaSidebar.forEach((btn) => {
        btn.addEventListener("click", () => {
            vistaActual = btn.dataset.vista || "mi-unidad";
            botonesVistaSidebar.forEach((b) => b.classList.toggle("sidebar__enlace--activo", b === btn));
            if (tituloPrincipal) {
                tituloPrincipal.textContent = TITULOS_VISTA[vistaActual] ?? "Mi unidad";
            }
            actualizarBreadcrumb();
            renderizarArchivos();
        });
    });

    // Filtra por tipo de archivo
    botonesFiltro.forEach((btn) => {
        btn.addEventListener("click", () => {
            tipoFiltro = btn.dataset.tipo || "todos";
            botonesFiltro.forEach((b) => b.classList.toggle("filtro-btn--activo", b === btn));
            renderizarArchivos();
        });
    });

    // Cambia el orden de los archivos
    selectOrden?.addEventListener("change", () => {
        criterioOrden = selectOrden.value;
        renderizarArchivos();
    });

    // Restablece la búsqueda y todos los filtros
    function limpiarFiltros() {
        textoBusqueda = "";
        tipoFiltro = "todos";
        if (inputBusqueda) inputBusqueda.value = "";
        botonesFiltro.forEach((b) => {
            b.classList.toggle("filtro-btn--activo", b.dataset.tipo === "todos");
        });
        renderizarArchivos();
    }

    botonesLimpiar.forEach((btn) => {
        btn.addEventListener("click", limpiarFiltros);
    });

    // FILTRADO Y ORDENAMIENTO DE ARCHIVOS
    function filtrarYOrdenarArchivos() {
        const filtrados = todosLosArchivos.filter((archivo) => {
            const enPapelera = papeleraIds.has(archivo.id);

            // Separa los archivos borrados de los activos
            if (vistaActual === "papelera" && !enPapelera) return false;
            if (vistaActual !== "papelera" && enPapelera) return false;

            // Filtra según la sección elegida (Destacados o Compartidos por otras personas)
            if (vistaActual === "destacados" && !destacadosIds.has(archivo.id)) return false;
            if (vistaActual === "compartidos" && archivo.propietario === "Tú") return false;

            // Filtra por el tipo seleccionado
            if (tipoFiltro !== "todos" && archivo.tipo !== tipoFiltro) return false;

            // Filtra por lo que el usuario escribió en el buscador
            if (textoBusqueda) {
                const coincideNombre = archivo.nombre.toLowerCase().includes(textoBusqueda);
                const coincideTipo = archivo.tipo.toLowerCase().includes(textoBusqueda);
                const coincidePropietario = archivo.propietario.toLowerCase().includes(textoBusqueda);
                if (!coincideNombre && !coincideTipo && !coincidePropietario) return false;
            }

            return true;
        });

        // Ordena los archivos resultantes según el criterio elegido
        filtrados.sort((a, b) => {
            switch (criterioOrden) {
                case "nombre-desc": // Z a la A
                    return b.nombre.localeCompare(a.nombre, "es", { sensitivity: "base" });
                case "fecha-desc": // Más nuevos primero
                    return b.fecha.localeCompare(a.fecha);
                case "tamano-desc": // Ordena por número de ID de mayor a menor
                    return b.id - a.id;
                case "nombre-asc": // A a la Z
                default:
                    return a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" });
            }
        });

        // En la sección "Recientes", prioriza los más nuevos si no se eligió otro orden
        if (vistaActual === "recientes" && criterioOrden === "nombre-asc") {
            filtrados.sort((a, b) => b.fecha.localeCompare(a.fecha));
        }

        return filtrados;
    }

    // MENÚ DE OPCIONES DE CADA ARCHIVO
    // Permite destacar o mandar a la papelera guardando el cambio directamente en el navegador
    async function abrirMenuArchivo(archivo) {
        const esDestacado = destacadosIds.has(archivo.id);
        const enPapelera = papeleraIds.has(archivo.id);

        const { value: accion } = await Swal.fire({
            title: archivo.nombre,
            html: `<p style="font-size:0.9rem;margin:0;">Tipo: <strong>${archivo.tipo}</strong> · Propietario: <strong>${archivo.propietario}</strong> · Fecha: <strong>${formatearFecha(archivo.fecha)}</strong></p>`,
            showCancelButton: true,
            showDenyButton: true,
            confirmButtonText: esDestacado ? "Quitar destacado" : "Destacar",
            denyButtonText: enPapelera ? "Restaurar" : "Mover a papelera",
            cancelButtonText: "Cerrar",
        });

        // Agrega o quita el archivo de la lista de destacados en el navegador
        if (accion === true) {
            if (esDestacado) {
                destacadosIds.delete(archivo.id);
            } else {
                destacadosIds.add(archivo.id);
            }
            guardarJSON(CLAVE_DESTACADOS, [...destacadosIds]);
            renderizarArchivos();
            // Agrega o quita el archivo de la papelera en el navegador
        } else if (accion === false) {
            if (enPapelera) {
                papeleraIds.delete(archivo.id);
            } else {
                papeleraIds.add(archivo.id);
            }
            guardarJSON(CLAVE_PAPELERA, [...papeleraIds]);
            renderizarArchivos();
        }
    }

    // CREACIÓN Y DIBUJADO DE TARJETAS EN PANTALLA
    function crearTarjeta(archivo) {
        const icono = "../assets/icons/icon_format/" + (ICONOS[archivo.tipo] ?? ICONOS.documento);
        const esDestacado = destacadosIds.has(archivo.id);

        const tarjeta = document.createElement("article");
        tarjeta.className = "archivo";
        tarjeta.innerHTML = `
        <div class="archivo__cabecera">
            <img class="icono archivo__icono" src="${icono}" alt="" width="20" height="20">
            <span class="archivo__nombre"></span>
            <button class="boton-icono archivo__opciones" type="button" aria-label="Más opciones">
                <img class="icono" src="../assets/icons/icon_utils/Icono_mas_opciones.webp" alt="" width="20" height="20">
            </button>
        </div>
        <div class="archivo__miniatura">
            <img class="icono" src="${icono}" alt="" width="100" height="100">
        </div>
        <p class="archivo__pie">
            <span>${archivo.propietario} · ${formatearFecha(archivo.fecha)}</span>
            ${esDestacado ? '<span class="estrella" aria-label="Destacado">★</span>' : ""}
        </p>`;

        const nombre = tarjeta.querySelector(".archivo__nombre");
        nombre.textContent = archivo.nombre;
        nombre.title = archivo.nombre;

        // Abre el menú de opciones al tocar los tres puntos
        tarjeta.querySelector(".archivo__opciones")?.addEventListener("click", (e) => {
            e.stopPropagation();
            abrirMenuArchivo(archivo);
        });

        // Muestra una ventana con la información del archivo al tocar la tarjeta
        tarjeta.addEventListener("click", () => {
            Swal.fire({
                icon: "info",
                title: archivo.nombre,
                text: `Propietario: ${archivo.propietario} | Tipo: ${archivo.tipo} | Fecha: ${formatearFecha(archivo.fecha)}`,
                confirmButtonText: "Aceptar",
            });
        });

        return tarjeta;
    }

    // Dibuja todos los archivos filtrados y actualiza los contadores o mensajes de vacío
    function renderizarArchivos() {
        const visibles = filtrarYOrdenarArchivos();
        const hayFiltrosActivos = Boolean(textoBusqueda) || tipoFiltro !== "todos";

        botonesLimpiar.forEach((btn) => {
            if (!btn.classList.contains("estado-vacio__boton")) {
                btn.hidden = !hayFiltrosActivos;
            }
        });

        marco?.replaceChildren(...visibles.map(crearTarjeta));
        aplicarModoVista();

        if (visibles.length === 0) {
            estado.hidden = true;
            if (estadoVacio) estadoVacio.hidden = false;
            return;
        }

        if (estadoVacio) estadoVacio.hidden = true;
        estado.hidden = false;
        estado.textContent = `Mostrando ${visibles.length} ${visibles.length === 1 ? "elemento" : "elementos"}.`;
    }

    // CARGA INICIAL DE DATOS
    // Lee la lista de archivos desde un archivo local (archivos.json)
    async function cargarArchivos() {
        estado.hidden = false;
        estado.textContent = "Cargando archivos…";
        if (estadoVacio) estadoVacio.hidden = true;
        marco.replaceChildren();

        try {
            const respuesta = await fetch("../data/archivos.json");
            if (!respuesta.ok) {
                throw new Error(`HTTP ${respuesta.status}`);
            }
            todosLosArchivos = await respuesta.json();

            if (todosLosArchivos.length === 0) {
                estado.textContent = "Todavía no tienes archivos.";
                return;
            }

            renderizarArchivos();
        } catch (error) {
            console.error(error);
            estado.textContent = "No pudimos cargar tus archivos. Revisa tu conexión e inténtalo de nuevo.";

            const r = await Swal.fire({
                icon: "error",
                title: "Error al cargar",
                text: "No se pudieron obtener tus archivos.",
                showCancelButton: true,
                confirmButtonText: "Reintentar",
                cancelButtonText: "Cerrar",
            });
            if (r.isConfirmed) cargarArchivos();
        }
    }
}