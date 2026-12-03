import { sb, send, enc, boldStatus, finalizar, marcarFallido, clean } from "./_lib.js";

// Página de "gracias": consulta a Bold el estado real del pago y, si está aprobado, lo registra.
export default async function handler(req, res) {
  try {
    const id = clean(new URL(req.url, "http://x").searchParams.get("orden"), 80);
    const [p] = await sb(`pedidos?id=eq.${enc(id)}&select=id,pago,tipo,cupo,invitado,nombre,total`);
    if (!p) return send(res, 404, { error: "Pedido no encontrado" });
    let out = p;
    if (p.pago === "pendiente") {
      const v = await boldStatus(id);
      const st = v && v.payment_status;
      if (st === "APPROVED") out = await finalizar(id, v.transaction_id);
      else if (st === "REJECTED" || st === "FAILED" || st === "VOIDED") { await marcarFallido(id, "rechazado"); out = { ...p, pago: "rechazado" }; }
    }
    send(res, 200, { id: out.id, pago: out.pago, tipo: out.tipo, cupo: out.cupo || null, invitado: out.invitado || null, nombre: out.nombre, total: out.total });
  } catch (e) { console.error(e); send(res, 500, { error: "No pudimos verificar el pago." }); }
}
