const formPlan = document.getElementById("form-cambiar-plan");
const estadoPago = document.getElementById("estado-pago");
const tablaPagos = document.getElementById("tabla-pagos");
const tablaBitacora = document.getElementById("tabla-bitacora");

async function cargarPagosYBitacora() {
    // 1. Obtener pagos descifrados desde api/pagos.php (AES_DECRYPT)
    const respPagos = await fetch("../api/pagos.php");
    if (respPagos.ok && tablaPagos) {
        const pagos = await respPagos.json();
        tablaPagos.innerHTML = pagos.length
            ? pagos.map((p) => `
                <tr style="border-bottom:1px solid var(--color-borde-suave);">
                    <td style="padding:0.5rem;">${p.fecha_pago}</td>
                    <td style="padding:0.5rem;">${p.plan}</td>
                    <td style="padding:0.5rem;">$${Number(p.monto).toFixed(2)}</td>
                    <td style="padding:0.5rem;">${p.metodo_pago}</td>
                    <td style="padding:0.5rem;">${p.dato_fiscal ?? "—"}</td>
                    <td style="padding:0.5rem;">${p.estado}</td>
                </tr>`).join("")
            : '<tr><td colspan="6" style="padding:0.5rem;">Sin pagos registrados.</td></tr>';
    }

    // 2. Obtener registros generados por Triggers desde bitacora_auditoria
    const respBit = await fetch("../api/archivos.php?bitacora=1");
    if (respBit.ok && tablaBitacora) {
        const eventos = await respBit.json();
        tablaBitacora.innerHTML = eventos.length
            ? eventos.map((e) => `
                <tr style="border-bottom:1px solid var(--color-borde-suave);">
                    <td style="padding:0.5rem;">${e.fecha_evento}</td>
                    <td style="padding:0.5rem;"><strong>${e.accion}</strong></td>
                    <td style="padding:0.5rem;">${e.tabla_afectada}</td>
                    <td style="padding:0.5rem;">${e.descripcion}</td>
                </tr>`).join("")
            : '<tr><td colspan="4" style="padding:0.5rem;">Sin movimientos registrados.</td></tr>';
    }
}

// 3. Ejecutar Transacción ACID (sp_procesar_suscripcion) al cambiar de plan
formPlan?.addEventListener("submit", async (e) => {
    e.preventDefault();
    estadoPago.className = "mensaje";
    estadoPago.textContent = "Procesando transacción…";

    const payload = {
        plan_id: Number(document.getElementById("plan_id").value),
        metodo_pago: document.getElementById("sub_metodo_pago").value,
        dato_fiscal: document.getElementById("sub_dato_fiscal").value.trim(),
    };

    const resp = await fetch("../api/pagos.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    const data = await resp.json();

    if (resp.ok && data.ok) {
        const nombresPlan = { 1: "Básico", 2: "Pro", 3: "Master" };
        const nombreNuevo = nombresPlan[payload.plan_id];
        if (nombreNuevo) {
            const elPlan = document.getElementById("plan-actual");
            const elResumen = document.getElementById("resumen-paquete");
            if (elPlan) elPlan.textContent = nombreNuevo;
            if (elResumen) elResumen.textContent = nombreNuevo;
        }

        estadoPago.className = "mensaje exito";
        estadoPago.textContent = data.mensaje;
        document.getElementById("sub_dato_fiscal").value = "";
        await cargarPagosYBitacora();
    } else {
        estadoPago.className = "mensaje error";
        estadoPago.textContent = data.error || "No se pudo procesar el pago.";
    }
});

cargarPagosYBitacora();