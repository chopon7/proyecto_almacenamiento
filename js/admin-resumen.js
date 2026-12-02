// Resumen del panel (admin/index.html)

import { iniciarPanel, pedir, mostrarEstado, formatearTamano, API_USUARIOS } from "./admin-comun.js";

const totalUsuarios = document.querySelector("#total-usuarios");
const totalEspacio = document.querySelector("#total-espacio");
const totalPlanes = document.querySelector("#total-planes");
const botonCrear = document.querySelector("#crear-usuario");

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

// formulario de crear usuario en un sweetalert
async function crearUsuario() {
    let planes;
    try {
        planes = await pedir(`${API_USUARIOS}?planes=1`);
    } catch (error) {
        mostrarEstado(`No se pudieron cargar los planes. ${error.message}`, true);
        return;
    }

    const { value: nuevo } = await Swal.fire({
        title: "Crear usuario",
        html: `
            <form class="swal-form" id="swal-crear" novalidate>
                <div class="campo">
                    <label for="swal-nombre">Nombre de usuario</label>
                    <input type="text" id="swal-nombre" minlength="3" maxlength="50" autocomplete="off" required>
                </div>
                <div class="campo">
                    <label for="swal-correo">Correo</label>
                    <input type="email" id="swal-correo" maxlength="120" autocomplete="off" required>
                </div>
                <div class="campo">
                    <label for="swal-contrasenia">Contraseña (mínimo 8 caracteres)</label>
                    <input type="password" id="swal-contrasenia" minlength="8" autocomplete="new-password" required>
                </div>
                <div class="campo">
                    <label for="swal-plan">Plan</label>
                    <select id="swal-plan"></select>
                </div>
                <div class="campo">
                    <label for="swal-rol">Rol</label>
                    <select id="swal-rol">
                        <option value="usuario" selected>Usuario</option>
                        <option value="admin">Administrador</option>
                    </select>
                </div>
            </form>`,
        customClass: {
            popup: "swal-tema",
            confirmButton: "button button--primary",
            cancelButton: "button button--secondary",
        },
        buttonsStyling: false,
        showCancelButton: true,
        confirmButtonText: "Crear usuario",
        cancelButtonText: "Cancelar",
        reverseButtons: true,
        focusConfirm: false,
        showLoaderOnConfirm: true,
        allowOutsideClick: () => !Swal.isLoading(),
        didOpen: (popup) => {
            // los planes con new Option para no meter html de la bd
            const select = popup.querySelector("#swal-plan");
            planes.forEach((p) => select.append(new Option(`${p.nombre} · ${p.limite_gb} GB`, p.id)));
            popup.querySelector("#swal-nombre").focus();
            // enter en cualquier campo = crear
            popup.querySelector("#swal-crear").addEventListener("submit", (e) => {
                e.preventDefault();
                Swal.clickConfirm();
            });
        },
        preConfirm: async () => {
            const popup = Swal.getPopup();
            const campos = {
                nombre: popup.querySelector("#swal-nombre"),
                correo: popup.querySelector("#swal-correo"),
                contrasenia: popup.querySelector("#swal-contrasenia"),
            };
            popup.querySelectorAll(".invalido").forEach((c) => c.classList.remove("invalido"));

            // mensajes propios para que digan como corregirlo
            const errores = {
                nombre: "El nombre debe tener al menos 3 caracteres.",
                correo: "Escribe un correo válido, por ejemplo nombre@correo.com.",
                contrasenia: "La contraseña debe tener al menos 8 caracteres.",
            };
            const malo = Object.keys(campos).find((k) => !campos[k].checkValidity());
            if (malo) {
                campos[malo].classList.add("invalido");
                campos[malo].focus();
                Swal.showValidationMessage(errores[malo]);
                return false;
            }

            try {
                return await pedir(API_USUARIOS, {
                    method: "POST",
                    body: {
                        nombre_usuario: campos.nombre.value.trim(),
                        correo: campos.correo.value.trim(),
                        contrasenia: campos.contrasenia.value,
                        plan_id: popup.querySelector("#swal-plan").value,
                        rol: popup.querySelector("#swal-rol").value,
                    },
                });
            } catch (error) {
                const campo = { nombre_usuario: "nombre", correo: "correo", contrasenia: "contrasenia" }[error.campo];
                if (campo) campos[campo].classList.add("invalido");
                Swal.showValidationMessage(error.message);
                return false;
            }
        },
    });

    if (!nuevo) return; // cancelo

    Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: `Se creó la cuenta de ${nuevo.nombre_usuario}`,
        timer: 2500,
        showConfirmButton: false,
        customClass: { popup: "swal-tema" },
    });
    cargarResumen();
}

const admin = await iniciarPanel();
if (admin) {
    cargarResumen();
    botonCrear.addEventListener("click", crearUsuario);
}
