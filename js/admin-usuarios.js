// CRUD de usuarios del panel (admin/usuarios.html)

import {
    iniciarPanel,
    pedir,
    mostrarEstado,
    formatearTamano,
    formatearFecha,
    ponerNombreAdmin,
    API_USUARIOS,
} from "./admin-comun.js";

const cuerpoTabla = document.querySelector("#cuerpo-tabla");
const plantillaFila = document.querySelector("#plantilla-fila");
const tablaVacia = document.querySelector("#tabla-vacia");

const formFiltros = document.querySelector("#filtros");
const inputBuscar = document.querySelector("#buscar-usuario");
const selectFiltroPlan = document.querySelector("#filtro-plan");

const dialogoCrear = document.querySelector("#dialogo-crear");
const formCrear = document.querySelector("#form-crear");

const dialogoVer = document.querySelector("#dialogo-ver");
const botonVerEditar = document.querySelector("#ver-editar");

const dialogoEditar = document.querySelector("#dialogo-editar");
const formEditar = document.querySelector("#form-editar");
const notaEditar = document.querySelector("#editar-nota");

const dialogoEliminar = document.querySelector("#dialogo-eliminar");
const correoEliminar = document.querySelector("#eliminar-correo");
const botonConfirmarEliminar = document.querySelector("#confirmar-eliminar");

const ROLES = { usuario: "Usuario", admin: "Administrador" };

let usuarios = [];
let planes = [];
let miId = null;
let idSeleccionado = null; // el usuario abierto en ver/editar/eliminar
let temporizadorBusqueda;

const buscarPorId = (id) => usuarios.find((u) => Number(u.id) === Number(id));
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
    mostrarEstado("Cargando usuarios…");
    try {
        [planes, usuarios] = await Promise.all([pedir(`${API_USUARIOS}?planes=1`), pedir(API_USUARIOS)]);
        llenarPlanes(selectFiltroPlan, true);
        llenarPlanes(formCrear.elements.plan_id);
        llenarPlanes(formEditar.elements.plan_id);
        renderizar();
    } catch (error) {
        mostrarEstado(`No se pudieron cargar los usuarios. ${error.message}`, true);
    }
}

function usuariosFiltrados() {
    const texto = inputBuscar.value.trim().toLowerCase();
    const plan = selectFiltroPlan.value;

    return usuarios.filter((u) => {
        const coincideTexto =
            texto === "" || u.nombre_usuario.toLowerCase().includes(texto) || u.correo.toLowerCase().includes(texto);
        const coincidePlan = plan === "" || String(u.plan_id) === plan;
        return coincideTexto && coincidePlan;
    });
}

// textContent y no innerHTML para no meter html de los datos
function crearFila(u) {
    const fila = plantillaFila.content.firstElementChild.cloneNode(true);
    const activo = estaActivo(u);

    fila.dataset.id = u.id;
    fila.classList.toggle("fila-usuario--suspendido", !activo);
    fila.querySelector(".fila-usuario__nombre").textContent = u.nombre_usuario;
    fila.querySelector(".fila-usuario__correo").textContent = u.correo;
    fila.querySelector(".fila-usuario__plan").textContent = u.plan_nombre;
    fila.querySelector(".fila-usuario__rol").textContent = ROLES[u.rol] ?? u.rol;
    fila.querySelector(".fila-usuario__espacio").textContent = formatearTamano(u.espacio_usado);

    const celdaEstado = fila.querySelector(".fila-usuario__estado");
    celdaEstado.dataset.estado = activo ? "activo" : "suspendido";
    celdaEstado.textContent = activo ? "Activo" : "Suspendido";

    fila.querySelector(".accion-ver").setAttribute("aria-label", `Ver datos de ${u.nombre_usuario}`);
    fila.querySelector(".accion-editar").setAttribute("aria-label", `Editar a ${u.nombre_usuario}`);

    const botonEliminar = fila.querySelector(".accion-eliminar");
    botonEliminar.setAttribute("aria-label", `Eliminar a ${u.nombre_usuario}`);
    if (Number(u.id) === miId) {
        botonEliminar.disabled = true;
        botonEliminar.title = "No puedes eliminar tu propia cuenta";
    }
    return fila;
}

function renderizar() {
    const lista = usuariosFiltrados();
    cuerpoTabla.replaceChildren(...lista.map(crearFila));

    tablaVacia.hidden = lista.length > 0;
    const n = lista.length;
    mostrarEstado(n === 1 ? "1 usuario encontrado" : `${n} usuarios encontrados`);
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
    const usuario = buscarPorId(boton.closest("tr").dataset.id);
    if (!usuario) return;

    if (boton.classList.contains("accion-ver")) abrirVer(usuario);
    else if (boton.classList.contains("accion-editar")) abrirEditar(usuario);
    else if (boton.classList.contains("accion-eliminar")) abrirEliminar(usuario);
});

// ver
function abrirVer(u) {
    idSeleccionado = u.id;
    const datos = {
        id: u.id,
        nombre: u.nombre_usuario,
        correo: u.correo,
        rol: ROLES[u.rol] ?? u.rol,
        plan: `${u.plan_nombre} · ${u.limite_gb} GB · $${Number(u.precio_mensual).toFixed(2)} al mes`,
        estado: estaActivo(u) ? "Activo" : "Suspendido",
        espacio: `${formatearTamano(u.espacio_usado)} de ${u.limite_gb} GB`,
        fecha: formatearFecha(u.fecha_registro),
    };
    dialogoVer.querySelector(".dialogo__titulo").textContent = `Datos de ${u.nombre_usuario}`;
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
    datos.nombre_usuario = datos.nombre_usuario.trim();
    datos.correo = datos.correo.trim();

    const boton = formCrear.querySelector('[type="submit"]');
    ocupado(boton, true);
    try {
        const nuevo = await pedir(API_USUARIOS, { method: "POST", body: datos });
        usuarios.push(nuevo);
        renderizar();
        dialogoCrear.hidePopover();
        avisoExito(`Se creó la cuenta de ${nuevo.nombre_usuario}`);
    } catch (error) {
        mensajeDialogo(dialogoCrear, error.message);
        marcarCampo(formCrear, error.campo);
    } finally {
        ocupado(boton, false);
    }
});

// editar
function abrirEditar(u) {
    idSeleccionado = u.id;
    const esMiCuenta = Number(u.id) === miId;
    const campos = formEditar.elements;

    dialogoEditar.querySelector(".dialogo__titulo").textContent = `Editar a ${u.nombre_usuario}`;
    campos.nombre_usuario.value = u.nombre_usuario;
    campos.correo.value = u.correo;
    campos.plan_id.value = u.plan_id;
    campos.rol.value = u.rol;
    campos.activo.value = estaActivo(u) ? "1" : "0";

    // el admin no se puede quitar el rol ni suspender a si mismo
    campos.rol.disabled = esMiCuenta;
    campos.activo.disabled = esMiCuenta;
    notaEditar.hidden = !esMiCuenta;

    marcarCampo(formEditar, null);
    mensajeDialogo(dialogoEditar, "");
    dialogoEditar.showPopover();
}

formEditar.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!formEditar.reportValidity()) return;

    // los select deshabilitados no entran en FormData
    const datos = Object.fromEntries(new FormData(formEditar));
    datos.nombre_usuario = datos.nombre_usuario.trim();
    datos.correo = datos.correo.trim();
    if ("activo" in datos) datos.activo = Number(datos.activo);

    const boton = formEditar.querySelector('[type="submit"]');
    ocupado(boton, true);
    try {
        const actualizado = await pedir(`${API_USUARIOS}?id=${idSeleccionado}`, { method: "PATCH", body: datos });
        usuarios = usuarios.map((u) => (Number(u.id) === Number(actualizado.id) ? actualizado : u));
        if (Number(actualizado.id) === miId) ponerNombreAdmin(actualizado.nombre_usuario);
        renderizar();
        dialogoEditar.hidePopover();
        avisoExito(`Se guardaron los cambios de ${actualizado.nombre_usuario}`);
    } catch (error) {
        mensajeDialogo(dialogoEditar, error.message);
        marcarCampo(formEditar, error.campo);
    } finally {
        ocupado(boton, false);
    }
});

// eliminar
function abrirEliminar(u) {
    idSeleccionado = u.id;
    dialogoEliminar.querySelector(".dialogo__titulo").textContent = `¿Eliminar a ${u.nombre_usuario}?`;
    correoEliminar.textContent = u.correo;
    mensajeDialogo(dialogoEliminar, "");
    dialogoEliminar.showPopover();
}

botonConfirmarEliminar.addEventListener("click", async () => {
    const usuario = buscarPorId(idSeleccionado);
    if (!usuario) return;

    ocupado(botonConfirmarEliminar, true);
    try {
        await pedir(`${API_USUARIOS}?id=${usuario.id}`, { method: "DELETE" });
        usuarios = usuarios.filter((u) => u !== usuario);
        renderizar();
        dialogoEliminar.hidePopover();
        avisoExito(`Se eliminó la cuenta de ${usuario.nombre_usuario}`);
    } catch (error) {
        mensajeDialogo(dialogoEliminar, error.message);
    } finally {
        ocupado(botonConfirmarEliminar, false);
    }
});

const admin = await iniciarPanel();
if (admin) {
    miId = Number(admin.id);
    cargarDatos();
}
