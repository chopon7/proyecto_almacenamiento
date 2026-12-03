const URL_API = "../api/archivos.php";

// CONEXIÓN CON LOS ELEMENTOS VISUALES DE LA PÁGINA 
const marco = document.querySelector(".archivos"); // Zona donde aparecen las tarjetas de archivos
const estado = document.querySelector(".estado"); // Texto que indica cuántos archivos se muestran o si están cargando
const estadoVacio = document.querySelector(".estado-vacio"); // Mensaje que sale cuando no hay resultados
const botonTema = document.querySelector(".header__theme"); // Botón para cambiar entre modo claro y oscuro
const inputBusqueda = document.querySelector("#buscador-archivos"); // Caja de texto para buscar
const botonBuscar = document.querySelector(".header__barra--boton"); // Botón de la lupa para buscar
const botonCuenta = document.querySelector(".header__cuenta-boton"); // Botón con la foto/nombre del usuario
const menuCuenta = document.querySelector(".header__cuenta-opciones"); // Menú que se despliega al tocar la cuenta

// Elementos del menú lateral y la barra de ubicación
const botonesVistaSidebar = document.querySelectorAll(".sidebar__enlace[data-vista]"); // Botones del menú izquierdo (Mi unidad, Papelera, etc.)
const tituloPrincipal = document.querySelector(".main__titulo"); // Título grande de la sección actual
const listaBreadcrumb = document.querySelector(".breadcrumb__lista"); // Ruta de navegación superior (ej. "Mi unidad")

// Botones de filtros, orden y forma de visualización
const botonesFiltro = document.querySelectorAll(".filtro-btn[data-tipo]"); // Botones para filtrar por tipo (Carpetas, Imágenes, etc.)
const selectOrden = document.querySelector("#ordenar-por"); // Lista desplegable para ordenar (A-Z, fecha, tamaño)
const botonesModoVista = document.querySelectorAll(".botones__vista .boton-icono[data-vista-modo]"); // Botones para ver en cuadrícula o en lista
const botonesLimpiar = document.querySelectorAll(".boton-limpiar"); // Botones para quitar los filtros aplicados

// --- CONFIGURACIÓN Y LISTAS DE APOYO ---
const CLAVE_TEMA = "tema";
const CLAVE_VISTA_MODO = "vista_modo";

// Relación entre cada tipo de archivo y la imagen de su ícono
const ICONOS = {
    carpeta: "Icono_Carpeta.webp",
    documento: "Icono_Documento_Texto.webp",
    audio: "Icono_Audio.webp",
    video: "Icono_Video.webp",
    imagen: "Icono_Imagen.webp",
    datos: "Icono_Datos.webp",
    comprimido: "Icono_Comprimidos-Empaquetados.webp",
};

// Nombres que se muestran en pantalla según la sección elegida
const TITULOS_VISTA = {
    "mi-unidad": "Mi unidad",
    "recientes": "Recientes",
    "destacados": "Destacados",
    "compartidos": "Compartidos conmigo",
    "papelera": "Papelera",
};

// sweetalert con los colores y botones del sitio (base.css)
const SWAL_TEMA = {
    customClass: {
        popup: "swal-tema",
        confirmButton: "button button--primary",
        denyButton: "button button--secondary",
        cancelButton: "button button--secondary",
    },
    buttonsStyling: false,
};

// MEMORIA TEMPORAL DE LA APLICACIÓN
let todosLosArchivos = []; // Lista completa con todos los archivos traídos del servidor
let vistaActual = "mi-unidad"; // Sección que el usuario está viendo ahora
let tipoFiltro = "todos"; // Filtro de tipo activo (por defecto muestra todos)
let criterioOrden = "nombre-asc"; // Orden actual (por defecto de la A a la Z)
let textoBusqueda = (new URLSearchParams(location.search).get("buscar") ?? "").toLowerCase(); // main.html?buscar=... desde configuracion
let modoVista = leerJSON(CLAVE_VISTA_MODO, "cuadricula"); // Forma de ver los archivos (cuadrícula o lista)

// FUNCIONES PARA RECORDAR PREFERENCIAS EN EL NAVEGADOR
function leerJSON(clave, valorPorDefecto) {
    try {
        const valorGuardado = localStorage.getItem(clave);
        return valorGuardado ? JSON.parse(valorGuardado) : valorPorDefecto;
    } catch {
        return valorPorDefecto;
    }
}

// Guarda un dato en el navegador para que no se pierda al recargar la página
function guardarJSON(clave, valor) {
    localStorage.setItem(clave, JSON.stringify(valor));
}

// CONTROL DEL MODO CLARO / OSCURO
// guardarTema() viene de tema.js: asi el tema es el mismo en todas las paginas
function sincronizarAriaTema() {
    const esClaro = document.documentElement.classList.contains("claro");
    botonTema?.setAttribute("aria-label", esClaro ? "Cambiar a tema oscuro" : "Cambiar a tema claro");
}
sincronizarAriaTema();

botonTema?.addEventListener("click", () => {
    guardarTema(document.documentElement.classList.contains("claro") ? "oscuro" : "claro");
    sincronizarAriaTema();
    renderizarArchivos(); // Para que los íconos de los archivos cambien según el tema
});

// MENÚ DE CUENTA DE USUARIO
botonCuenta?.addEventListener("click", (e) => {
    e.stopPropagation(); // Evita que el clic cierre el menú inmediatamente
    const abierto = menuCuenta?.classList.toggle("header__cuenta-opciones--abierto");
    botonCuenta.setAttribute("aria-expanded", String(Boolean(abierto)));
});

// Si el usuario hace clic en cualquier parte fuera del menú de cuenta, lo cierra
document.addEventListener("click", (e) => {
    if (!e.target.closest(".header__cuenta")) {
        menuCuenta?.classList.remove("header__cuenta-opciones--abierto");
        botonCuenta?.setAttribute("aria-expanded", "false");
    }
});

// HERRAMIENTAS PARA DAR FORMATO A TEXTOS 
// Convierte una fecha (ej. "2026-12-01") a un formato legible (ej. "1 dic 2026")
function formatearFecha(fechaISO) {
    if (!fechaISO) return "";
    return new Date(fechaISO + "T00:00").toLocaleDateString("es-MX", {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

// Convierte un peso en bytes a una medida fácil de entender (B, KB, MB o GB)
function formatearTamano(bytes) {
    if (!bytes || bytes <= 0) return "—";
    const unidades = ["B", "KB", "MB", "GB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), unidades.length - 1);
    return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${unidades[i]}`;
}

// ACTUALIZACIÓN DE LA INTERFAZ Y MODOS DE VISTA
// Cambia el texto de la ruta superior según la sección en la que estemos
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

// Acomoda los archivos en forma de cuadrícula o de lista y resalta el botón activo
function aplicarModoVista() {
    const esLista = modoVista === "lista";
    marco?.classList.toggle("archivos--lista", esLista);

    botonesModoVista.forEach((btn) => {
        const activa = btn.dataset.vistaModo === modoVista;
        btn.classList.toggle("boton-icono--activo", activa);
    });
}

// Escucha cuando el usuario cambia entre vista de cuadrícula o vista de lista
botonesModoVista.forEach((btn) => {
    btn.addEventListener("click", () => {
        modoVista = btn.dataset.vistaModo || "cuadricula";
        guardarJSON(CLAVE_VISTA_MODO, modoVista);
        aplicarModoVista();
    });
});

// BÚSQUEDA, NAVEGACIÓN Y FILTROS
// Toma lo escrito en el buscador y vuelve a dibujar los archivos que coincidan
function ejecutarBusqueda() {
    textoBusqueda = (inputBusqueda?.value ?? "").trim().toLowerCase();
    renderizarArchivos();
}

// Busca en tiempo real mientras se escribe o al presionar el botón de buscar
if (inputBusqueda && textoBusqueda) inputBusqueda.value = textoBusqueda;
inputBusqueda?.addEventListener("input", ejecutarBusqueda);
botonBuscar?.addEventListener("click", ejecutarBusqueda);

// Controla los clics en el menú lateral izquierdo
botonesVistaSidebar.forEach((btn) => {
    btn.addEventListener("click", () => {
        const vista = btn.dataset.vista || "mi-unidad";

        // Si tocó el botón de agregar, abre la ventana para crear un archivo y detiene el resto
        if (vista === "agregar-archivo") {
            abrirModalNuevo();
            return;
        }

        // Cambia a la sección elegida, actualiza títulos y muestra los archivos correspondientes
        vistaActual = vista;
        botonesVistaSidebar.forEach((b) => b.classList.toggle("sidebar__enlace--activo", b === btn));
        if (tituloPrincipal) {
            tituloPrincipal.textContent = TITULOS_VISTA[vistaActual] ?? "Mi unidad";
        }
        actualizarBreadcrumb();
        renderizarArchivos();
    });
});

// Filtra los archivos cuando se toca un botón de tipo (Documentos, Imágenes, etc.)
botonesFiltro.forEach((btn) => {
    btn.addEventListener("click", () => {
        tipoFiltro = btn.dataset.tipo || "todos";
        botonesFiltro.forEach((b) => b.classList.toggle("filtro-btn--activo", b === btn));
        renderizarArchivos();
    });
});

// Cambia el orden de los archivos cuando se elige otra opción en el selector
selectOrden?.addEventListener("change", () => {
    criterioOrden = selectOrden.value;
    renderizarArchivos();
});

// Borra la búsqueda y regresa los filtros a "Todos"
function limpiarFiltros() {
    textoBusqueda = "";
    tipoFiltro = "todos";
    if (inputBusqueda) inputBusqueda.value = "";
    botonesFiltro.forEach((b) => {
        b.classList.toggle("filtro-btn--activo", b.dataset.tipo === "todos");
    });
    renderizarArchivos();
}

// Conecta los botones de "Limpiar filtros" con la función anterior
botonesLimpiar.forEach((btn) => {
    btn.addEventListener("click", limpiarFiltros);
});

// LÓGICA PRINCIPAL DE FILTRADO Y ORDENAMIENTO
// Decide qué archivos deben verse en pantalla y en qué orden
function filtrarYOrdenarArchivos() {
    const tiposPrincipales = ["carpeta", "documento", "imagen"];

    // 1. Filtrado: descarta los archivos que no cumplen con las condiciones actuales
    const filtrados = todosLosArchivos.filter((archivo) => {
        const enPapelera = Boolean(Number(archivo.en_papelera));
        const esDestacado = Boolean(Number(archivo.destacado));
        const esCompartido = Boolean(Number(archivo.compartido));

        // Si estamos en papelera, solo muestra lo borrado; si no, oculta lo borrado
        if (vistaActual === "papelera" && !enPapelera) return false;
        if (vistaActual !== "papelera" && enPapelera) return false;

        // Filtra según la sección del menú lateral (Destacados o Compartidos)
        if (vistaActual === "destacados" && !esDestacado) return false;
        if (vistaActual === "compartidos" && !esCompartido) return false;

        // Filtra por el tipo de archivo seleccionado
        if (tipoFiltro !== "todos") {
            if (tipoFiltro === "otro") {
                if (tiposPrincipales.includes(archivo.tipo)) return false;
            } else if (archivo.tipo !== tipoFiltro) {
                return false;
            }
        }

        // Filtra si el texto buscado aparece en el nombre, tipo o dueño del archivo
        if (textoBusqueda) {
            const coincideNombre = archivo.nombre.toLowerCase().includes(textoBusqueda);
            const coincideTipo = archivo.tipo.toLowerCase().includes(textoBusqueda);
            const coincidePropietario = (archivo.propietario ?? "").toLowerCase().includes(textoBusqueda);
            if (!coincideNombre && !coincideTipo && !coincidePropietario) return false;
        }

        return true; // Si pasó todas las pruebas, el archivo se muestra
    });

    // 2. Ordenamiento: acomoda los archivos filtrados según la opción elegida
    filtrados.sort((a, b) => {
        switch (criterioOrden) {
            case "nombre-desc": // De la Z a la A
                return b.nombre.localeCompare(a.nombre, "es", { sensitivity: "base" });
            case "fecha-desc": // Más recientes primero
                return (b.fecha ?? "").localeCompare(a.fecha ?? "");
            case "tamano-desc": // Más pesados primero
                return Number(b.tamano || 0) - Number(a.tamano || 0);
            case "nombre-asc": // De la A a la Z
            default:
                return a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" });
        }
    });

    // Si estamos en "Recientes" y no se cambió el orden manual, ordena por fecha más nueva
    if (vistaActual === "recientes" && criterioOrden === "nombre-asc") {
        filtrados.sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? ""));
    }

    return filtrados;
}

// ACCIONES SOBRE CADA ARCHIVO
// Envía cambios al servidor (por ejemplo: destacar o mandar a la papelera) y actualiza la pantalla
async function actualizarEstadoArchivo(archivo, cambios) {
    try {
        const respuesta = await fetch(`${URL_API}?id=${archivo.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(cambios),
        });

        if (!respuesta.ok) {
            throw new Error(`HTTP ${respuesta.status}`);
        }

        const actualizado = await respuesta.json();
        Object.assign(archivo, actualizado); // Actualiza el archivo en nuestra lista local
        renderizarArchivos(); // Vuelve a dibujar la pantalla con el cambio hecho
    } catch (error) {
        console.error(error);
        Swal.fire({
            ...SWAL_TEMA,
            icon: "error",
            title: "No se pudo actualizar",
            text: "Inténtalo de nuevo más tarde.",
            confirmButtonText: "Aceptar",
        });
    }
}

// Muestra una ventana emergente con opciones para destacar o eliminar/restaurar un archivo
async function abrirMenuArchivo(archivo) {
    const esDestacado = Boolean(Number(archivo.destacado));
    const enPapelera = Boolean(Number(archivo.en_papelera));

    const { value: accion } = await Swal.fire({
        ...SWAL_TEMA,
        title: archivo.nombre,
        html: `<p style="font-size:0.9rem;margin:0;">Tipo: <strong>${archivo.tipo}</strong> · Tamaño: <strong>${formatearTamano(archivo.tamano)}</strong> · Fecha: <strong>${formatearFecha(archivo.fecha)}</strong></p>`,
        showCancelButton: true,
        showDenyButton: true,
        confirmButtonText: esDestacado ? "Quitar destacado" : "Destacar",
        denyButtonText: enPapelera ? "Restaurar" : "Mover a papelera",
        cancelButtonText: "Cerrar",
    });

    // Según el botón que tocó el usuario, guarda el cambio correspondiente
    if (accion === true) {
        await actualizarEstadoArchivo(archivo, { destacado: esDestacado ? 0 : 1 });
    } else if (accion === false) {
        await actualizarEstadoArchivo(archivo, { en_papelera: enPapelera ? 0 : 1 });
    }
}

// DIBUJADO DE TARJETAS EN PANTALLA
function crearTarjeta(archivo) {
    let icono = "../assets/icons/icon_format/";
    if (document.documentElement.classList.contains("claro")) {
        icono += (ICONOS[archivo.tipo] ?? ICONOS.documento).replace(".webp", "_claro.webp");
    } else {
        icono += (ICONOS[archivo.tipo] ?? ICONOS.documento);
    }
    const esDestacado = Boolean(Number(archivo.destacado));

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
            <span>${archivo.propietario ?? "Tú"} · ${formatearFecha(archivo.fecha)}</span>
            ${esDestacado ? '<span class="estrella" aria-label="Destacado">★</span>' : ""}
        </p>`;

    // Coloca el nombre de forma segura para evitar errores con caracteres especiales
    const nombre = tarjeta.querySelector(".archivo__nombre");
    nombre.textContent = archivo.nombre;
    nombre.title = archivo.nombre;

    // Al tocar los tres puntitos, abre el menú de acciones del archivo
    tarjeta.querySelector(".archivo__opciones")?.addEventListener("click", (e) => {
        e.stopPropagation(); // Evita que se abra también la ventana de detalles
        abrirMenuArchivo(archivo);
    });

    // Al tocar cualquier otra parte de la tarjeta, muestra una ventana con los detalles del archivo
    tarjeta.addEventListener("click", () => {
        Swal.fire({
            ...SWAL_TEMA,
            icon: "info",
            title: archivo.nombre,
            text: `Propietario: ${archivo.propietario ?? "Tú"} | Tipo: ${archivo.tipo} | Tamaño: ${formatearTamano(archivo.tamano)} | Fecha: ${formatearFecha(archivo.fecha)}`,
            confirmButtonText: "Aceptar",
        });
    });

    return tarjeta;
}

// Limpia el área de archivos y dibuja todos los elementos que deben verse en este momento
function renderizarArchivos() {
    const visibles = filtrarYOrdenarArchivos();
    const hayFiltrosActivos = Boolean(textoBusqueda) || tipoFiltro !== "todos";

    // Muestra u oculta el botón de "Limpiar filtros" según sea necesario
    botonesLimpiar.forEach((btn) => {
        if (!btn.classList.contains("estado-vacio__boton")) {
            btn.hidden = !hayFiltrosActivos;
        }
    });

    // Reemplaza los archivos anteriores en pantalla por los nuevos
    marco?.replaceChildren(...visibles.map(crearTarjeta));
    aplicarModoVista();

    // Si no hay archivos para mostrar, enseña el mensaje de "No se encontraron resultados"
    if (visibles.length === 0) {
        estado.hidden = true;
        if (estadoVacio) estadoVacio.hidden = false;
        return;
    }

    // Si hay archivos, oculta el mensaje vacío y muestra el contador (ej. "Mostrando 5 elementos.")
    if (estadoVacio) estadoVacio.hidden = true;
    estado.hidden = false;
    estado.textContent = `Mostrando ${visibles.length} ${visibles.length === 1 ? "elemento" : "elementos"}.`;
}

// CARGA INICIAL DE DATOS
// Pide la lista completa de archivos al servidor cuando se abre la página
async function cargarArchivos() {
    estado.hidden = false;
    estado.textContent = "Cargando archivos…";
    if (estadoVacio) estadoVacio.hidden = true;
    marco.replaceChildren();

    try {
        const respuesta = await fetch(URL_API);

        // Si el usuario no ha iniciado sesión, lo redirige a la pantalla de login
        if (respuesta.status === 401) {
            window.location.href = "iniciar-sesion.html";
            return;
        }

        if (!respuesta.ok) {
            throw new Error(`HTTP ${respuesta.status}`);
        }

        // Guarda los archivos recibidos y los muestra en pantalla
        todosLosArchivos = await respuesta.json();

        if (todosLosArchivos.length === 0) {
            estado.textContent = "Todavía no tienes archivos.";
            return;
        }

        renderizarArchivos();
    } catch (error) {
        // Si falla la conexión o el servidor, muestra un aviso con opción para reintentar
        console.error(error);
        estado.textContent = "No pudimos cargar tus archivos. Revisa tu conexión e inténtalo de nuevo.";

        const r = await Swal.fire({
            ...SWAL_TEMA,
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

// CREACIÓN DE UN NUEVO ARCHIVO O CARPETA
// Abre un formulario emergente para registrar un nuevo elemento y enviarlo al servidor
async function abrirModalNuevo() {
    // Busca las carpetas que no estén en la papelera para ofrecerlas como ubicación
    const carpetasDisponibles = todosLosArchivos.filter(
        (a) => a.tipo === "carpeta" && !Boolean(Number(a.en_papelera))
    );

    const opcionesCarpetas = carpetasDisponibles
        .map((c) => `<option value="${c.id}">${c.nombre}</option>`)
        .join("");

    // Muestra la ventana con el formulario
    const { value: formValues } = await Swal.fire({
        ...SWAL_TEMA,
        title: "Nuevo elemento",
        width: "520px",
        html: `
            <div style="display:flex;flex-direction:column;gap:0.65rem;text-align:left;font-size:0.9rem;">
                <label>
                    Nombre *
                    <input id="swal-nombre" class="swal2-input" style="margin:0.25rem 0 0;width:100%;box-sizing:border-box;" placeholder="Ej. Proyecto_Final.pdf o Tareas">
                </label>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.65rem;">
                    <label>
                        Tipo *
                        <select id="swal-tipo" class="swal2-select" style="margin:0.25rem 0 0;width:100%;box-sizing:border-box;">
                            <option value="documento">Documento</option>
                            <option value="carpeta">Carpeta</option>
                            <option value="imagen">Imagen</option>
                            <option value="audio">Audio</option>
                            <option value="video">Video</option>
                            <option value="datos">Datos</option>
                            <option value="comprimido">Comprimido</option>
                            <option value="web">Web</option>
                            <option value="ejecutable">Ejecutable</option>
                            <option value="sistema">Sistema</option>
                            <option value="otro">Otro</option>
                        </select>
                    </label>

                    <label>
                        Ubicación (Carpeta)
                        <select id="swal-carpeta" class="swal2-select" style="margin:0.25rem 0 0;width:100%;box-sizing:border-box;">
                            <option value="">Mi unidad (Raíz)</option>
                            ${opcionesCarpetas}
                        </select>
                    </label>
                </div>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.65rem;">
                    <label>
                        Tipo MIME
                        <input id="swal-mime" class="swal2-input" style="margin:0.25rem 0 0;width:100%;box-sizing:border-box;" placeholder="Ej. application/pdf">
                    </label>

                    <label>
                        Tamaño (bytes)
                        <input id="swal-tamano" type="number" min="0" value="0" class="swal2-input" style="margin:0.25rem 0 0;width:100%;box-sizing:border-box;">
                    </label>
                </div>

                <label>
                    Nombre guardado en disco
                    <input id="swal-guardado" maxlength="50" class="swal2-input" style="margin:0.25rem 0 0;width:100%;box-sizing:border-box;" placeholder="Ej. f8a9d2c1_proyecto.pdf">
                </label>

                <div style="display:flex;gap:1.5rem;margin-top:0.35rem;">
                    <label style="display:flex;align-items:center;gap:0.4rem;cursor:pointer;">
                        <input id="swal-destacado" type="checkbox">
                        Marcar como destacado
                    </label>
                    <label style="display:flex;align-items:center;gap:0.4rem;cursor:pointer;">
                        <input id="swal-compartido" type="checkbox">
                        Compartido
                    </label>
                </div>
            </div>
        `,
        // Se ejecuta apenas se abre la ventana para bloquear campos que no aplican a carpetas
        didOpen: () => {
            const selectTipo = document.getElementById("swal-tipo");
            const inputMime = document.getElementById("swal-mime");
            const inputTamano = document.getElementById("swal-tamano");
            const inputGuardado = document.getElementById("swal-guardado");

            const alternarCamposArchivo = () => {
                const esCarpeta = selectTipo.value === "carpeta";
                inputMime.disabled = esCarpeta;
                inputTamano.disabled = esCarpeta;
                inputGuardado.disabled = esCarpeta;

                if (esCarpeta) {
                    inputMime.value = "";
                    inputTamano.value = "0";
                    inputGuardado.value = "";
                }
            };

            selectTipo.addEventListener("change", alternarCamposArchivo);
            alternarCamposArchivo();
        },
        focusConfirm: false,
        showCancelButton: true,
        confirmButtonText: "Guardar",
        cancelButtonText: "Cancelar",
        // Revisa que los datos escritos sean válidos antes de enviarlos
        preConfirm: () => {
            const nombre = document.getElementById("swal-nombre").value.trim();
            const tipo = document.getElementById("swal-tipo").value;
            const carpetaRaw = document.getElementById("swal-carpeta").value;
            const mime = document.getElementById("swal-mime").value.trim();
            const tamano = Number(document.getElementById("swal-tamano").value);
            const nombre_guardado = document.getElementById("swal-guardado").value.trim();
            const destacado = document.getElementById("swal-destacado").checked ? 1 : 0;
            const compartido = document.getElementById("swal-compartido").checked ? 1 : 0;

            if (!nombre) {
                Swal.showValidationMessage("Escribe un nombre válido.");
                return false;
            }
            if (nombre.includes("/") || nombre.includes("\\")) {
                Swal.showValidationMessage("El nombre no puede contener / ni \\.");
                return false;
            }
            if (tamano < 0 || Number.isNaN(tamano)) {
                Swal.showValidationMessage("El tamaño en bytes debe ser 0 o mayor.");
                return false;
            }
            if (nombre_guardado.length > 50) {
                Swal.showValidationMessage("El nombre guardado no puede superar 50 caracteres.");
                return false;
            }

            // Empaqueta los datos listos para mandarlos al servidor
            return {
                nombre,
                tipo,
                carpeta_id: carpetaRaw === "" ? null : Number(carpetaRaw),
                mime: tipo === "carpeta" || mime === "" ? null : mime,
                tamano: tipo === "carpeta" ? 0 : Math.floor(tamano),
                nombre_guardado: tipo === "carpeta" || nombre_guardado === "" ? null : nombre_guardado,
                destacado,
                compartido,
            };
        },
    });

    // Si el usuario canceló la ventana, no hace nada
    if (!formValues) return;

    // Envía los datos del nuevo archivo al servidor para guardarlo
    try {
        const respuesta = await fetch(URL_API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(formValues),
        });

        const data = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(data.error || `HTTP ${respuesta.status}`);
        }

        // Agrega el nuevo elemento a la lista y actualiza la vista en pantalla
        todosLosArchivos.push(data);
        renderizarArchivos();

        Swal.fire({
            ...SWAL_TEMA,
            icon: "success",
            title: "Guardado",
            text: `"${data.nombre}" se agregó correctamente.`,
            timer: 1500,
            showConfirmButton: false,
        });
    } catch (error) {
        console.error(error);
        Swal.fire({
            ...SWAL_TEMA,
            icon: "error",
            title: "Error al crear",
            text: error.message || "No se pudo guardar en la base de datos.",
            confirmButtonText: "Aceptar",
        });
    }
}

cargarArchivos();