import crypto from "node:crypto";
import { CONFIG, sb, rpc, send, readJson, clean, enc, adminOk, finalizar, avisarCompra } from "./_lib.js";

const ESTADOS = ["Por despachar", "Despachado", "Por recoger", "Recoge en el evento", "Entregado"];
const slug = s => (s || "").trim().split(/\s+/)[0].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12) || "inv";

async function todo() {
  const [pedidos, invitados, avisos] = await Promise.all([
    sb("pedidos?select=*&order=creado.desc&limit=500"),
    sb("invitados?select=*&order=creado.asc"),
    sb("avisos?select=*&order=fecha.desc&limit=500")
  ]);
  // los intentos de pago sin completar se muestran solo durante 2 días
  const corte = Date.now() - 2 * 864e5;
  // Un solo pago sin completar por persona (el más reciente), y ninguno si esa persona ya pagó.
  const quien = p => p.invitado || p.correo || p.celular || p.id;
  const pagaron = new Set(pedidos.filter(p => p.pago === "aprobado").map(quien)), vistos = new Set();
  const lista = pedidos.filter(p => {
    if (p.pago === "aprobado") return true;
    if (p.pago === "verificar") { if (pagaron.has(quien(p))) return false; vistos.add(quien(p)); return true; }
    if (new Date(p.creado).getTime() <= corte || pagaron.has(quien(p)) || vistos.has(quien(p))) return false;
    vistos.add(quien(p)); return true;
  });
  return { pedidos: lista, invitados, avisos };
}

export default async function handler(req, res) {
  if (!adminOk(req)) return send(res, 401, { error: "Contraseña incorrecta" });
  try {
    if (req.method === "GET") return send(res, 200, await todo());
    const b = await readJson(req);
    if (b.action === "probaraviso") {
      await avisarCompra({ id: "PRUEBA", nombre: "Prueba de aviso", celular: "-", correo: "-", items: [{ id: "preventa", q: 1 }], total: 55000, envio: 0, pago: "aprobado", direccion: "Esto es una prueba", ciudad: "" }, "Prueba: así te llegará el aviso de cada compra");
      return send(res, 200, { ok: true });
    }
    if (b.action === "crear") {
      const nombre = clean(b.nombre, 120), celular = clean(b.celular, 30);
      if (!nombre || !celular) return send(res, 400, { error: "Escribe el nombre y el celular." });
      const code = slug(nombre) + "-" + crypto.randomBytes(3).toString("hex");
      await sb("invitados", { method: "POST", body: { code, nombre, celular, tipo: ["especial", "simbolica", "libre"].includes(b.tipo) ? b.tipo : "compra" }, prefer: "return=minimal" });
    } else if (b.action === "estado") {
      if (!ESTADOS.includes(b.estado)) return send(res, 400, { error: "Estado no válido" });
      await sb(`pedidos?id=eq.${enc(clean(b.id, 80))}`, { method: "PATCH", body: { estado: b.estado } });
    } else if (b.action === "entregado" || b.action === "direccion") {
      // Control de libros por entregar: marca la entrega o guarda la dirección de envío.
      const code = clean(b.code, 80);
      const [g] = await sb(`invitados?code=eq.${enc(code)}&select=enviados`);
      if (!g) return send(res, 404, { error: "Invitado no encontrado" });
      const enviados = { ...(g.enviados || {}) };
      if (b.action === "entregado") {
        if (b.on) enviados.entregado = new Date().toISOString(); else delete enviados.entregado;
        await sb(`pedidos?invitado=eq.${enc(code)}&pago=eq.aprobado`, { method: "PATCH", body: { estado: b.on ? "Entregado" : "Por despachar" } });
      } else {
        const dir = clean(b.direccion, 300);
        if (dir) enviados.direccion = dir; else delete enviados.direccion;
      }
      await sb(`invitados?code=eq.${enc(code)}`, { method: "PATCH", body: { enviados } });
      return send(res, 200, await todo());
    } else if (b.action === "enviado") {
      const code = clean(b.code, 80), kind = clean(b.kind, 20);
      if (!/^[a-z]+$/.test(kind)) return send(res, 400, { error: "Mensaje no válido" });
      const [g] = await sb(`invitados?code=eq.${enc(code)}&select=enviados`);
      if (!g) return send(res, 404, { error: "Invitado no encontrado" });
      const enviados = { ...(g.enviados || {}) };
      if (b.on) enviados[kind] = new Date().toISOString(); else delete enviados[kind];
      await sb(`invitados?code=eq.${enc(code)}`, { method: "PATCH", body: { enviados } });
      return send(res, 200, { ok: true });
    } else if (b.action === "verificar") {
      const id = clean(b.id, 80);
      if (b.ok) await finalizar(id, "nequi");
      else await sb(`pedidos?id=eq.${enc(id)}&pago=eq.verificar`, { method: "PATCH", body: { pago: "no llegó" } });
    } else if (b.action === "flex") {
      await sb(`invitados?code=eq.${enc(clean(b.code, 80))}&tipo=eq.compra`, { method: "PATCH", body: { flex: !!b.on } });
    } else if (b.action === "marca") {
      if (b.campo === "libro") {
        // Cortesía con libro: el invitado recibe un código para reclamar su ejemplar.
        await sb(`invitados?code=eq.${enc(clean(b.code, 80))}&tipo=in.(especial,libre)`, { method: "PATCH", body: { libro: b.on ? "regalo" : "" } });
        return send(res, 200, await todo());
      }
      if (b.campo === "cortesia") {
        // Invitado "sin compra" que pasa a cortesía familia: libera su cupo de venta.
        await sb(`invitados?code=eq.${enc(clean(b.code, 80))}&tipo=eq.libre`, { method: "PATCH", body: { tipo: "especial", equipo: false, cupo: null } });
        return send(res, 200, await todo());
      }
      const campo = { tiempo: "mas_tiempo", equipo: "equipo" }[b.campo];
      if (!campo) return send(res, 400, { error: "Marca no válida" });
      await sb(`invitados?code=eq.${enc(clean(b.code, 80))}`, { method: "PATCH", body: { [campo]: !!b.on } });
    } else if (b.action === "noasiste") {
      const c = enc(clean(b.code, 80));
      if (b.on) await sb(`invitados?code=eq.${c}&estado=in.(sin-respuesta,espera)`, { method: "PATCH", body: { estado: "no-asiste" } });
      else await sb(`invitados?code=eq.${c}&estado=eq.no-asiste`, { method: "PATCH", body: { estado: "sin-respuesta" } });
    } else if (b.action === "anular") {
      // Anula un pago registrado a mano (por fuera de la página), p. ej. si quedó duplicado. No toca pagos de Bold.
      await sb(`pedidos?id=eq.${enc(clean(b.id, 80))}&bold_tx=eq.fuera-del-sitio&pago=eq.aprobado`, { method: "PATCH", body: { pago: "anulado" } });
    } else if (b.action === "pagolibro") {
      // Invitado "sin compra" que pagó su libro por fuera: se registra la venta y su libro deja de ser cortesía.
      const code = clean(b.code, 80);
      const [g] = await sb(`invitados?code=eq.${enc(code)}&tipo=eq.libre&select=*`);
      if (!g) return send(res, 400, { error: "Esta invitación no se puede marcar así." });
      if (g.libro && !["regalo", "apartar", "sinoferta", "simbolica"].includes(g.libro)) return send(res, 400, { error: "Ya tiene su libro pagado." });
      const id = "AD-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomBytes(2).toString("hex").toUpperCase();
      await sb("pedidos", { method: "POST", body: { id, pago: "verificar", tipo: "apartar", invitado: g.code, nombre: g.nombre, correo: g.correo || "", celular: g.celular || "",
        items: [{ id: "preventa", q: 1 }], envio: 0, total: CONFIG.productos.preventa.precio, estado: "Recoge en el evento", ciudad: "Lanzamiento", direccion: "Recoge en el evento" }, prefer: "return=minimal" });
      await finalizar(id, "fuera-del-sitio");
    } else if (b.action === "asistira") {
      // Ya pagó su libro (p. ej. para recoger) y ahora sí va: toma cupo sin cobrarle de nuevo.
      const code = clean(b.code, 80);
      const [g] = await sb(`invitados?code=eq.${enc(code)}&tipo=in.(compra,simbolica)&estado=in.(sin-respuesta,espera,no-asiste,cancelo)&select=*`);
      if (!g || !g.libro) return send(res, 400, { error: "Esta invitación no tiene un libro pagado." });
      const n = await rpc("tomar_puesto", { p_code: code, p_max: CONFIG.evento.cupos });
      if (!n) return send(res, 409, { error: "Ya no hay cupos de venta." });
      await sb(`pedidos?invitado=eq.${enc(code)}&tipo=eq.recoger&pago=eq.aprobado`, { method: "PATCH", body: { tipo: "evento", estado: "Recoge en el evento", ciudad: "Lanzamiento", direccion: "Recoge en el evento", cupo: n, nota: "Puesto " + n } });
    } else if (b.action === "pagofuera") {
      // Pagó por Nequi o transferencia fuera de la página: se registra el pedido y se le asigna su cupo.
      const code = clean(b.code, 80);
      const [g] = await sb(`invitados?code=eq.${enc(code)}&tipo=in.(compra,simbolica)&estado=in.(sin-respuesta,espera,no-asiste)&select=*`);
      if (!g || g.libro) return send(res, 400, { error: "Esta invitación no se puede confirmar así." });
      const id = "AD-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomBytes(2).toString("hex").toUpperCase();
      await sb("pedidos", { method: "POST", body: { id, pago: "verificar", tipo: "evento", invitado: g.code, nombre: g.nombre, correo: g.correo || "", celular: g.celular || "",
        items: [{ id: "preventa", q: 1 }], envio: 0, total: CONFIG.productos.preventa.precio, estado: "Recoge en el evento", ciudad: "Lanzamiento", direccion: "Recoge en el evento" }, prefer: "return=minimal" });
      const p = await finalizar(id, "fuera-del-sitio");
      if (!p || !p.cupo) return send(res, 409, { error: "Se registró el pago, pero ya no había cupos de venta." });
    } else if (b.action === "liberar") {
      await sb(`invitados?code=eq.${enc(clean(b.code, 80))}&estado=eq.confirmado`, { method: "PATCH", body: { estado: "cancelo", cupo: null } });
    } else return send(res, 400, { error: "Acción no válida" });
    send(res, 200, await todo());
  } catch (e) { console.error(e); send(res, 500, { error: "Algo falló: " + e.message.slice(0, 200) }); }
}
