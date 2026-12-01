// Resumen del panel (admin/index.html)

import { iniciarPanel, pedir, mostrarEstado, formatearTamano, API_USUARIOS } from "./admin-comun.js";

const totalUsuarios = document.querySelector("#total-usuarios");
const totalEspacio = document.querySelector("#total-espacio");
const totalPlanes = document.querySelector("#total-planes");

async function cargarResumen() {
    mostrarEstado("Cargando resumen…");
    try {
        const resumen = await pedir(`${API_USUARIOS}?resumen=1`);
        totalUsuarios.textContent = resumen.usuarios;
        totalEspacio.textContent = formatearTamano(resumen.espacio);
        totalPlanes.textContent = resumen.planes;
        mostrarEstado("");
    } catch (error) {
        [totalUsuarios, totalEspacio, totalPlanes].forEach((dd) => (dd.textContent = "—"));
        mostrarEstado(`No se pudo cargar el resumen. ${error.message}`, true);
    }
}

const admin = await iniciarPanel();
if (admin) {
    cargarResumen();
}
