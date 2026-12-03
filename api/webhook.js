import { send, readRaw, webhookOk, finalizar, marcarFallido } from "./_lib.js";

// Bold avisa aquí cada pago. Se valida la firma y se registra el pedido.
export const config = { api: { bodyParser: false } };

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Método no permitido" });
  const raw = await readRaw(req);
  if (!webhookOk(raw, req.headers["x-bold-signature"])) return send(res, 400, { error: "Firma no válida" });
  try {
    const ev = JSON.parse(raw.toString("utf8"));
    const ref = ev?.data?.metadata?.reference;
    if (ref) {
      if (ev.type === "SALE_APPROVED") await finalizar(ref, ev?.data?.payment_id);
      if (ev.type === "SALE_REJECTED") await marcarFallido(ref, "rechazado");
    }
  } catch (e) { console.error(e); }
  send(res, 200, { ok: true });
}
