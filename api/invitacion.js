import { CONFIG, sb, rpc, send, readJson, clean, validEmail, enc, vistaInvitado } from "./_lib.js";

// GET ?code=  → datos de la invitación
// POST {code, action, datos} → confirmar (especial), no, reabrir, espera, reconfirmar, cancelar
export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const code = clean(new URL(req.url, "http://x").searchParams.get("code"), 80);
      const v = await vistaInvitado(code);
      return v ? send(res, 200, v) : send(res, 404, { error: "Invitación no encontrada" });
    }
    if (req.method !== "POST") return send(res, 405, { error: "Método no permitido" });
    const b = await readJson(req), code = clean(b.code, 80), d = b.datos || {};
    const v = await vistaInvitado(code);
    if (!v) return send(res, 404, { error: "Invitación no encontrada" });
    const g = v.invitado, path = `invitados?code=eq.${enc(code)}`;
    const patch = body => sb(path, { method: "PATCH", body });

    switch (b.action) {
      case "confirmar": {
        if (g.tipo !== "especial" && g.tipo !== "libre") return send(res, 400, { error: "Para confirmar debes apartar tu libro." });
        if (!d.acepto) return send(res, 400, { error: "Acepta la política de tratamiento de datos para continuar." });
        if (!validEmail(d.correo) || !clean(d.celular)) return send(res, 400, { error: "Revisa tu correo y tu celular." });
        await patch({ correo: clean(d.correo, 120), celular: clean(d.celular, 30) });
        // "libre": confirma sin compra pero ocupa uno de los cupos de venta.
        if (g.tipo === "libre") { const n = await rpc("tomar_puesto", { p_code: code, p_max: CONFIG.evento.cupos }); if (!n) return send(res, 409, { error: "Los cupos se llenaron." }); break; }
        // Las invitaciones especiales (cortesía) tienen sus propios lugares.
        if (g.estado !== "confirmado") await patch({ estado: "confirmado", confirmado_en: new Date().toISOString(), reconfirmado: false, cupo: null });
        break;
      }
      case "separar": {
        // Quien ya dijo que sí por WhatsApp puede separar su cupo hoy y apartar su libro después.
        if (g.tipo !== "compra" || !g.flex || (g.estado !== "sin-respuesta" && g.estado !== "espera")) return send(res, 400, { error: "Para confirmar debes apartar tu libro." });
        if (!d.acepto) return send(res, 400, { error: "Acepta la política de tratamiento de datos para continuar." });
        if (!validEmail(d.correo) || !clean(d.celular)) return send(res, 400, { error: "Revisa tu correo y tu celular." });
        await patch({ correo: clean(d.correo, 120), celular: clean(d.celular, 30), tipo: "libre", libro: "apartar" });
        const n = await rpc("tomar_puesto", { p_code: code, p_max: CONFIG.evento.cupos });
        if (!n) { await patch({ tipo: "compra", libro: "" }); return send(res, 409, { error: "Los cupos se llenaron." }); }
        break;
      }
      case "no": if (g.estado !== "confirmado") await patch({ estado: "no-asiste" }); break;
      case "reabrir": if (g.estado === "no-asiste" && (g.tipo === "especial" || !g.libro)) await patch({ estado: "sin-respuesta" }); break;
      case "espera": if (g.estado === "sin-respuesta" || g.estado === "no-asiste") await patch({ estado: "espera", espera_desde: new Date().toISOString() }); break;
      case "reconfirmar": if (g.estado === "confirmado") await patch({ reconfirmado: true }); break;
      case "cancelar": if (g.estado === "confirmado") await patch({ estado: "cancelo", cupo: null }); break;
      default: return send(res, 400, { error: "Acción no válida" });
    }
    send(res, 200, await vistaInvitado(code));
  } catch (e) { console.error(e); send(res, 500, { error: "Algo falló. Intenta de nuevo." }); }
}
