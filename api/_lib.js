import crypto from "node:crypto";
import { CONFIG } from "../config.js";

export { CONFIG };
const SB = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_KEY || "";
export const enc = encodeURIComponent;

// --- Supabase (REST) ---
export async function sb(path, { method = "GET", body, prefer } = {}) {
  const headers = { apikey: KEY, "Content-Type": "application/json" };
  if (KEY.startsWith("eyJ")) headers.Authorization = "Bearer " + KEY;
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${SB}/rest/v1/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error("Base de datos: " + t);
  return t ? JSON.parse(t) : null;
}
export const rpc = (fn, args) => sb("rpc/" + fn, { method: "POST", body: args });

// --- respuestas ---
export function send(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}
export async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const raw = await readRaw(req);
  try { return JSON.parse(raw.toString("utf8") || "{}"); } catch (e) { return {}; }
}
export async function readRaw(req) {
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === "string" ? Buffer.from(c) : c);
  return Buffer.concat(chunks);
}
export const clean = (s, max = 200) => String(s ?? "").trim().slice(0, max);
export const validEmail = s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || ""));

// --- Bold ---
export const BOLD_SECRET = process.env.BOLD_SECRET_KEY || "";
export const BOLD_KEY = process.env.BOLD_API_KEY || "";
export const isTest = () => (process.env.BOLD_ENV || "pruebas") !== "produccion";
export const integrity = (orderId, amount, currency = "COP") =>
  crypto.createHash("sha256").update(`${orderId}${amount}${currency}${BOLD_SECRET}`).digest("hex");
// Firma del webhook: HMAC-SHA256 (hex) del cuerpo crudo codificado en Base64. En pruebas la llave es vacía.
export function webhookOk(raw, signature) {
  const key = isTest() ? "" : BOLD_SECRET;
  const expected = crypto.createHmac("sha256", key).update(raw.toString("base64")).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(String(signature || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export async function boldStatus(orderId) {
  const r = await fetch("https://payments.api.bold.co/v2/payment-voucher/" + enc(orderId), { headers: { Authorization: "x-api-key " + BOLD_KEY } });
  if (!r.ok) return null;
  return r.json();
}

// --- invitados / cupos ---
export async function contarConfirmados() {
  const rows = await sb("invitados?select=code&estado=eq.confirmado&tipo=neq.especial");
  return rows.length;
}
export async function vistaInvitado(code) {
  const [g] = await sb(`invitados?code=eq.${enc(code)}&select=code,nombre,celular,correo,tipo,estado,cupo,libro,reconfirmado,espera_desde,flex`);
  if (!g) return null;
  const confirmados = await contarConfirmados();
  let posicion = null;
  if (g.estado === "espera") {
    const esp = await sb("invitados?select=code&estado=eq.espera&order=espera_desde.asc");
    posicion = esp.findIndex(x => x.code === code) + 1;
  }
  const [ver] = await sb(`pedidos?invitado=eq.${enc(code)}&pago=eq.verificar&select=id,total,tipo&order=creado.desc&limit=1`);
  return { invitado: g, libres: Math.max(0, CONFIG.evento.cupos - confirmados), posicion, verificando: ver || null };
}

// --- cerrar un pago aprobado (se puede llamar varias veces sin duplicar) ---
export async function finalizar(id, tx) {
  const [p] = await sb(`pedidos?id=eq.${enc(id)}&select=*`);
  if (!p) return null;
  if (p.pago === "aprobado") return p;
  const upd = { pago: "aprobado", bold_tx: tx || p.bold_tx || null };
  const libro = (p.items || []).map(i => CONFIG.productos[i.id]?.nombre || i.id).join(" + ");
  if (p.tipo === "evento" && p.invitado) {
    await sb(`invitados?code=eq.${enc(p.invitado)}`, { method: "PATCH", body: { correo: p.correo, celular: p.celular, libro } });
    const n = await rpc("tomar_puesto", { p_code: p.invitado, p_max: CONFIG.evento.cupos });
    if (n) { upd.cupo = n; upd.nota = "Puesto " + n; }
    else upd.nota = "Pagó pero ya no había cupos: contactar";
  }
  if (p.tipo === "apartar" && p.invitado) {
    await sb(`invitados?code=eq.${enc(p.invitado)}`, { method: "PATCH", body: { correo: p.correo, celular: p.celular, libro } });
  }
  if (p.tipo === "recoger" && p.invitado) {
    await sb(`invitados?code=eq.${enc(p.invitado)}`, { method: "PATCH", body: { correo: p.correo, celular: p.celular, libro, estado: "no-asiste" } });
  }
  await sb(`pedidos?id=eq.${enc(id)}&pago=neq.aprobado`, { method: "PATCH", body: upd });
  return { ...p, ...upd };
}
export async function marcarFallido(id, estado) {
  await sb(`pedidos?id=eq.${enc(id)}&pago=eq.pendiente`, { method: "PATCH", body: { pago: estado } });
}

// --- panel ---
export function adminOk(req) {
  const pass = process.env.ADMIN_PASSWORD || "";
  const got = String(req.headers["x-admin-pass"] || "");
  if (!pass || !got) return false;
  const a = crypto.createHash("sha256").update(pass).digest(), b = crypto.createHash("sha256").update(got).digest();
  return crypto.timingSafeEqual(a, b);
}
