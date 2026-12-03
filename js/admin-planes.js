// CRUD de planes del panel (admin/planes.html)

import {
    iniciarPanel,
    pedir,
    mostrarEstado,
    formatearTamano,
    formatearFecha,
    ponerNombreAdmin,
    API_PLANES,
} from "./admin-comun.js";

const cuerpoTabla = document.querySelector("#cuerpo-tabla");
const plantillaFila = document.querySelector("#plantilla-fila");
const tablaVacia = document.querySelector("#tabla-vacia");

const formFiltros = document.querySelector("#filtros");
const inputBuscar = document.querySelector("#buscar-plan");
const selectFiltroPlan = document.querySelector("#filtro-plan");

const dialogoCrear = document.querySelector("#dialogo-crear");
const formCrear = document.querySelector("#form-crear");

const dialogoVer = document.querySelector("#dialogo-ver");
const botonVerEditar = document.querySelector("#ver-editar");

const dialogoEditar = document.querySelector("#dialogo-editar");
const formEditar = document.querySelector("#form-editar");

const dialogoEliminar = document.querySelector("#dialogo-eliminar");
const claveEliminar = document.querySelector("#eliminar-clave");
const botonConfirmarEliminar = document.querySelector("#confirmar-eliminar");


let planes = [];
let idSeleccionado = null; // el usuario abierto en ver/editar/eliminar
let temporizadorBusqueda;

const buscarPorId = (id) => planes.find((u) => Number(u.id) === Number(id));
const estaActivo = (u) => Number(u.activo) === 1;

function mensajeDialogo(dialogo, texto) {
    const parrafo = dialogo.querySelector('.mensaje[role="alert"]');
    if (!parrafo) return;
    parrafo.textContent = texto;
    parrafo.classList.toggle("error", texto !== "");
}

// desactiva el boton mientras espera al servidor
function ocupado(boton, siONo) {
    if (!boton) return;
    boton.disabled = siONo;
    boton.classList.toggle("button--cargando", siONo);
}

function avisoExito(texto) {
    Swal.fire({ toast: true, position: "top-end", icon: "success", title: texto, timer: 2500, showConfirmButton: false });
}

function llenarPlanes(select, conTodos = false) {
    select.replaceChildren();
    if (conTodos) select.append(new Option("Todos los planes", ""));
    planes.forEach((p) => {
        const texto = conTodos ? p.nombre : `${p.nombre} · ${p.limite_gb} GB`;
        select.append(new Option(texto, p.id));
    });
}

// pone en rojo el campo que rechazo el servidor
function marcarCampo(form, campo) {
    form.querySelectorAll(".invalido").forEach((c) => c.classList.remove("invalido"));
    const input = campo && form.elements[campo];
    if (input) {
        input.classList.add("invalido");
        input.focus();
    }
}

async function cargarDatos() {
    mostrarEstado("Cargando planes…");
    try {
        [planes] = await Promise.all([pedir(`${API_PLANES}`)]);
        llenarPlanes(selectFiltroPlan, true);
        renderizar();
    } catch (error) {
        mostrarEstado(`No se pudieron cargar los planes. ${error.message}`, true);
    }
}

function planesFiltrados() {
    const texto = inputBuscar.value.trim().toLowerCase();
    const plan = selectFiltroPlan.value;

    return planes.filter((p) => {
        const coincideTexto =
            texto === "" || p.nombre.toLowerCase().includes(texto) || p.descripcion.toLowerCase().includes(texto);
        const coincidePlan = plan === "" || String(p.id) === plan;
        return coincideTexto && coincidePlan;
    });
}

// textContent y no innerHTML para no meter html de los datos
function crearFila(p) {
    const fila = plantillaFila.content.firstElementChild.cloneNode(true);
    const activo = estaActivo(p);

    fila.dataset.id = p.id;
    fila.classList.toggle("fila-plan--oculto", !activo);
    fila.querySelector(".fila-plan__clave").textContent = p.clave;
    fila.querySelector(".fila-plan__nombre").textContent = p.nombre;
    fila.querySelector(".fila-plan__limite-gb").textContent = `${p.limite_gb} GB`;
    fila.querySelector(".fila-plan__precio-mensual").textContent = `$${Number(p.precio_mensual).toFixed(2)}`;
    fila.querySelector(".fila-plan__usuarios").textContent = p.usuarios;

    // texto y no solo color
    const celdaEstado = fila.querySelector(".fila-plan__estado");
    celdaEstado.dataset.estado = activo ? "visible" : "oculto";
    celdaEstado.textContent = activo ? "Visible" : "Oculto";

    fila.querySelector(".accion-ver").setAttribute("aria-label", `Ver datos de ${p.nombre}`);
    fila.querySelector(".accion-editar").setAttribute("aria-label", `Editar ${p.nombre}`);

    const botonEliminar = fila.querySelector(".accion-eliminar");
    botonEliminar.setAttribute("aria-label", `Eliminar ${p.nombre}`);

    return fila;
}

function renderizar() {
    const lista = planesFiltrados();
    cuerpoTabla.replaceChildren(...lista.map(crearFila));

    tablaVacia.hidden = lista.length > 0;
    const n = lista.length;
    mostrarEstado(n === 1 ? "1 plan encontrado" : `${n} planes encontrados`);
}

// filtros
inputBuscar.addEventListener("input", () => {
    clearTimeout(temporizadorBusqueda);
    temporizadorBusqueda = setTimeout(renderizar, 300);
});
selectFiltroPlan.addEventListener("change", renderizar);
formFiltros.addEventListener("reset", () => setTimeout(renderizar)); // el reset limpia despues del evento
formFiltros.addEventListener("submit", (e) => e.preventDefault());

// botones de cada fila
cuerpoTabla.addEventListener("click", (e) => {
    const boton = e.target.closest("button");
    if (!boton) return;
    const plan = buscarPorId(boton.closest("tr").dataset.id);
    if (!plan) return;

    if (boton.classList.contains("accion-ver")) abrirVer(plan);
    else if (boton.classList.contains("accion-editar")) abrirEditar(plan);
    else if (boton.classList.contains("accion-eliminar")) abrirEliminar(plan);
});

// ver
function abrirVer(p) {
    idSeleccionado = p.id;
    const datos = {
        id: p.id,
        nombre: p.nombre,
        clave: p.clave,
        descripcion: p.descripcion,
        caracteristicas: p.caracteristicas,
        destacado: p.destacado ? "Sí" : "No",
        limite_gb: `${p.limite_gb} GB`,
        precio_mensual: `$${Number(p.precio_mensual).toFixed(2)} al mes`,
        usuarios: p.usuarios,
        activo: estaActivo(p) ? "Visible en el sitio" : "Oculto",
    };
    dialogoVer.querySelector(".dialogo__titulo").textContent = `Datos del plan ${p.nombre}`;
    dialogoVer.querySelectorAll("[data-campo]").forEach((dd) => {
        dd.textContent = datos[dd.dataset.campo];
    });
    dialogoVer.showPopover();
}

botonVerEditar.addEventListener("click", () => {
    const usuario = buscarPorId(idSeleccionado);
    dialogoVer.hidePopover();
    if (usuario) abrirEditar(usuario);
});

// crear
dialogoCrear.addEventListener("toggle", (e) => {
    if (e.newState !== "open") return;
    formCrear.reset();
    marcarCampo(formCrear, null);
    mensajeDialogo(dialogoCrear, "");
});

formCrear.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!formCrear.reportValidity()) return;

    const datos = Object.fromEntries(new FormData(formCrear));
    datos.nombre = datos.nombre.trim();
    datos.descripcion = datos.descripcion.trim();
    datos.caracteristicas = datos.caracteristicas.trim();
    datos.destacado = formCrear.elements.destacado.checked ? 1 : 0;

    const boton = formCrear.querySelector('[type="submit"]');
    ocupado(boton, true);
    try {
        const nuevo = await pedir(API_PLANES, { method: "POST", body: datos });
        planes.push(nuevo);
        renderizar();
        dialogoCrear.hidePopover();
        avisoExito(`Se creó el plan ${nuevo.nombre}`);
    } catch (error) {
        mensajeDialogo(dialogoCrear, error.message);
        marcarCampo(formCrear, error.campo);
    } finally {
        ocupado(boton, false);
    }
});

// editar
function abrirEditar(p) {
    idSeleccionado = p.id;
    const campos = formEditar.elements;

    dialogoEditar.querySelector(".dialogo__titulo").textContent = `Editar ${p.nombre}`;
    campos.clave.value = p.clave;
    campos.clave.readOnly = true;
    campos.nombre.value = p.nombre;
    campos.descripcion.value = p.descripcion;
    campos.caracteristicas.value = p.caracteristicas;
    campos.limite_gb.value = p.limite_gb;
    campos.precio_mensual.value = p.precio_mensual;
    campos.destacado.checked = p.destacado === "1";
    Number(p.destacado) === 1
    campos.activo.value = estaActivo(p) ? "1" : "0";


    marcarCampo(formEditar, null);
    mensajeDialogo(dialogoEditar, "");
    dialogoEditar.showPopover();
}

formEditar.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!formEditar.reportValidity()) return;

    // los select deshabilitados no entran en FormData
    const datos = Object.fromEntries(new FormData(formEditar));
    datos.nombre = datos.nombre.trim();
    datos.descripcion = datos.descripcion.trim();
    datos.caracteristicas = datos.caracteristicas.trim();
    datos.destacado = formEditar.elements.destacado.checked ? 1 : 0;
    if ("activo" in datos) datos.activo = Number(datos.activo);

    const boton = formEditar.querySelector('[type="submit"]');
    ocupado(boton, true);
    try {
        const actualizado = await pedir(`${API_PLANES}?id=${idSeleccionado}`, { method: "PATCH", body: datos });
        planes = planes.map((p) => (Number(p.id) === Number(actualizado.id) ? actualizado : p));
        renderizar();
        dialogoEditar.hidePopover();
        avisoExito(`Se guardaron los cambios del plan ${actualizado.nombre}`);
    } catch (error) {
        mensajeDialogo(dialogoEditar, error.message);
        marcarCampo(formEditar, error.campo);
    } finally {
        ocupado(boton, false);
    }
});

// eliminar
function abrirEliminar(p) {
    idSeleccionado = p.id;
    dialogoEliminar.querySelector(".dialogo__titulo").textContent = `Eliminar ${p.nombre}`;
    claveEliminar.value = p.nombre;
    mensajeDialogo(dialogoEliminar, "");
    dialogoEliminar.showPopover();
}

botonConfirmarEliminar.addEventListener("click", async () => {
    const plan = buscarPorId(idSeleccionado);
    if (!plan) return;

    ocupado(botonConfirmarEliminar, true);
    try {
        await pedir(`${API_PLANES}?id=${plan.id}`, { method: "DELETE" });
        planes = planes.filter((p) => p !== plan);
        renderizar();
        dialogoEliminar.hidePopover();
        avisoExito(`Se eliminó el plan ${plan.nombre}`);
    } catch (error) {
        mensajeDialogo(dialogoEliminar, error.message);
    } finally {
        ocupado(botonConfirmarEliminar, false);
    }
});

const admin = await iniciarPanel();
if (admin) {
    cargarDatos();
}
