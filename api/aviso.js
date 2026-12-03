import { sb, send, readJson, clean } from "./_lib.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Método no permitido" });
  try {
    const b = await readJson(req);
    if (!b.acepto) return send(res, 400, { error: "Acepta la política de tratamiento de datos para continuar." });
    const nombre = clean(b.nombre, 120), celular = clean(b.celular, 30);
    if (!nombre || !celular) return send(res, 400, { error: "Escribe tu nombre y tu WhatsApp." });
    await sb("avisos", { method: "POST", body: { nombre, celular }, prefer: "return=minimal" });
    send(res, 200, { ok: true });
  } catch (e) { console.error(e); send(res, 500, { error: "No pudimos guardar tus datos. Intenta de nuevo." }); }
}
