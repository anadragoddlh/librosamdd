import crypto from "node:crypto";
import { precio, codigoValido, enPersonaCod } from "../config.js";
import { CONFIG, sb, send, readJson, clean, validEmail, integrity, BOLD_KEY, enc, contarConfirmados, avisarCompra } from "./_lib.js";

// Crea el pedido con el precio calculado aquí (nunca el que manda el navegador)
// y devuelve los datos firmados para abrir el botón de pagos de Bold.
export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Método no permitido" });
  try {
    const b = await readJson(req);
    const d = b.datos || {};
    const P = CONFIG.productos;
    if (!d.acepto) return send(res, 400, { error: "Acepta la política de tratamiento de datos para continuar." });
    if (!validEmail(d.correo) || !clean(d.celular)) return send(res, 400, { error: "Revisa tu correo y tu celular." });

    const pedido = { id: "AD-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomBytes(2).toString("hex").toUpperCase(),
      pago: "pendiente", correo: clean(d.correo, 120), celular: clean(d.celular, 30), dedicatoria: clean(d.dedicatoria, 300) };

    if (b.tipo === "tienda") {
      const items = Object.entries(b.items || {}).filter(([k, q]) => P[k] && Number.isInteger(q) && q > 0 && q <= 20).map(([id, q]) => ({ id, q }));
      if (!items.length) return send(res, 400, { error: "Tu carrito está vacío." });
      const zona = CONFIG.envios[d.zona] ? d.zona : "bq";
      const cod = codigoValido(d.codigo), persona = enPersonaCod(cod);
      if (!clean(d.nombre) || (!persona && (!clean(d.ciudad) || !clean(d.direccion)))) return send(res, 400, { error: "Completa los datos de envío." });
      const sub = items.reduce((a, i) => a + precio(i.id, cod) * i.q, 0);
      if (cod) pedido.nota = "Código " + cod;
      const envio = persona || sub >= CONFIG.envioGratisDesde ? 0 : CONFIG.envios[zona].precio;
      Object.assign(pedido, { tipo: "tienda", estado: persona ? "Por recoger" : "Por despachar", nombre: clean(d.nombre, 120), ciudad: persona ? "Entrega en persona" : CONFIG.envios[zona].label + " · " + clean(d.ciudad, 120),
        direccion: persona ? "Se entrega en persona" : clean(d.direccion, 200), items, envio, total: sub + envio,
        regalo: d.regalo ? { para: clean(d.para, 120), tarjeta: clean(d.tarjeta, 300) } : null });
    } else if (b.tipo === "evento" || b.tipo === "recoger" || b.tipo === "apartar") {
      const k = b.k === "combo" ? "combo" : "preventa";
      const [g] = await sb(`invitados?code=eq.${enc(clean(b.code, 80))}&select=*`);
      if (!g) return send(res, 404, { error: "No encontramos esta invitación." });
      if (b.tipo === "apartar" && !(g.tipo === "libre" && g.estado === "confirmado" && g.libro !== "sinoferta")) return send(res, 400, { error: "Esta invitación no puede apartar libro." });
      if (b.tipo === "evento") {
        if (g.tipo === "especial" || g.tipo === "libre") return send(res, 400, { error: "Tu invitación no requiere compra." });
        if (g.estado === "confirmado") return send(res, 400, { error: "Tu asistencia ya está confirmada." });
        if ((await contarConfirmados()) >= CONFIG.evento.cupos) return send(res, 409, { error: "Los cupos se llenaron." });
      }
      Object.assign(pedido, { tipo: b.tipo, invitado: g.code, nombre: g.nombre, items: [{ id: k, q: 1 }], envio: 0, total: P[k].precio,
        estado: b.tipo === "recoger" ? "Por recoger" : "Recoge en el evento",
        ciudad: b.tipo === "recoger" ? "Invitado que no asiste" : "Lanzamiento", direccion: b.tipo === "recoger" ? "Recoge en Barranquilla" : "Recoge en el evento" });
    } else return send(res, 400, { error: "Pedido no válido." });

    // Transferencia a Nequi: queda "por verificar" hasta que se apruebe en el panel.
    if (b.medio === "nequi") pedido.pago = "verificar";
    await sb("pedidos", { method: "POST", body: pedido, prefer: "return=minimal" });
    if (b.medio === "nequi") await avisarCompra(pedido, "Nueva compra por transferencia (por verificar)");
    if (b.medio === "nequi") return send(res, 200, { nequi: true, orderId: pedido.id, amount: pedido.total, tipo: pedido.tipo });
    const amount = String(pedido.total);
    const site = (process.env.SITE_URL || ("https://" + req.headers.host)).replace(/\/$/, "");
    const description = pedido.items.map(i => P[i.id].nombre).join(" + ").slice(0, 100);
    send(res, 200, {
      orderId: pedido.id, amount, currency: "COP", apiKey: BOLD_KEY, integritySignature: integrity(pedido.id, amount),
      description: description.length >= 2 ? description : "Libros", redirectionUrl: site + "/gracias",
      customerData: JSON.stringify({ email: pedido.correo, fullName: pedido.nombre, phone: pedido.celular.replace(/\D/g, "").slice(-10), dialCode: "+57" })
    });
  } catch (e) { console.error(e); send(res, 500, { error: "No pudimos iniciar el pago. Intenta de nuevo." }); }
}
