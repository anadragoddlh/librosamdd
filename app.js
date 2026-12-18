import { CONFIG, precio, codigoValido, enPersonaCod } from "./config.js";

const $ = (s, r = document) => r.querySelector(s);
const cop = n => "$" + Number(n).toLocaleString("es-CO");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const P = CONFIG.productos, E = CONFIG.evento;
const dias = Math.max(0, Math.ceil((new Date(E.fechaISO) - Date.now()) / 864e5));
const ESTADOS = ["Por despachar", "Despachado", "Por recoger", "Recoge en el evento", "Entregado"];
const LABEL = { "sin-respuesta": ["Sin responder", "wait"], "confirmado": ["Confirmado", "ok"], "espera": ["Lista de espera", "list"], "cancelo": ["Canceló", "alert"], "no-asiste": ["No asistirá", "no"] };
const ORDEN = { "confirmado": 0, "sin-respuesta": 1, "espera": 2, "cancelo": 3, "no-asiste": 4 };
const isEsp = g => g && (g.tipo === "especial" || g.tipo === "libre");
const esCort = g => g && g.tipo === "especial";
const isSim = g => g && (g.tipo === "simbolica" || g.libro === "simbolica");
const isReg = g => isEsp(g) && g.libro === "regalo";
const isApa = g => g && g.tipo === "libre" && (!g.libro || g.libro === "apartar");
const SIN_LIBRO = ["regalo", "simbolica", "apartar", "sinoferta"];
const libroPagado = g => isEsp(g) && g.libro && !SIN_LIBRO.includes(g.libro);
const qrSvg = t => { try { const q = window.qrcode(0, "M"); q.addData(t); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { return ""; } };
const KIND = g => g.estado === "sin-respuesta" ? (diaLimite() ? "limite" : "invitacion") : g.estado === "confirmado" ? (g.reconfirmado ? "vispera" : "recordatorio") : g.estado === "espera" ? "cupo" : "entrega";
const KLAB = { invitacion: "Invitación enviada", limite: "Recordatorio del 8 enviado", recordatorio: "Recordatorio enviado", vispera: "Mensaje enviado", cupo: "Aviso de cupo enviado", entrega: "Mensaje enviado" };
const enviado = g => !!(g.enviados || {})[KIND(g)];
const codLibro = g => String(g.code || "").split("-").pop().toUpperCase();
const hoyBog = () => new Date(Date.now() - 5 * 36e5).toISOString().slice(0, 10);
const diaLimite = () => hoyBog() === E.limiteISO.slice(0, 10);
const pasoLimite = () => hoyBog() > E.limiteISO.slice(0, 10);
const first = g => (g.nombre || "").trim().split(/\s+/)[0];
const wa = (cel, text) => { let d = String(cel || "").replace(/\D/g, ""); if (d.length === 10 && d[0] === "3") d = "57" + d; return d ? "https://wa.me/" + d + "?text=" + encodeURIComponent(text) : ""; };
const CHK = `<label class="chk"><input type="checkbox" name="acepto" value="si"><span>Acepto la <button type="button" class="linkish" data-legal="datos">política de tratamiento de datos</button></span></label>`;

const S = { cart: {}, sheet: null, draft: null, frag: null, legal: null, back: null, msg: "", flow: null, confirm: null,
  guest: null, info: null, avisado: false, admin: null, pass: "", gracias: null, busy: false };
try { S.cart = JSON.parse(localStorage.getItem("carrito") || "{}"); } catch (e) {}
try { S.pass = sessionStorage.getItem("panel") || ""; } catch (e) {}
const leerCod = () => { try { const u = new URLSearchParams(location.search).get("codigo"); if (u && codigoValido(u)) { localStorage.setItem("codigo", codigoValido(u)); return codigoValido(u); } return codigoValido(localStorage.getItem("codigo")); } catch (e) { return ""; } };
let COD = leerCod();
const setCod = v => { COD = codigoValido(v); try { COD ? localStorage.setItem("codigo", COD) : localStorage.removeItem("codigo"); } catch (e) {} };
const saveCart = () => { try { localStorage.setItem("carrito", JSON.stringify(S.cart)); } catch (e) {} };

function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 3600); }
async function api(path, body, extraHeaders = {}) {
  const r = await fetch(path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...extraHeaders }, body: body ? JSON.stringify(body) : undefined });
  let data = {}; try { data = await r.json(); } catch (e) {}
  if (!r.ok) { const err = new Error(data.error || "Algo falló. Intenta de nuevo."); err.status = r.status; throw err; }
  return data;
}
const adminApi = (body) => api("/api/admin", body || null, { "x-admin-pass": S.pass });

// ---------- rutas ----------
function route() {
  const p = location.pathname;
  if (p.startsWith("/panel")) return "panel";
  if (p.startsWith("/i/")) return "inv";
  if (p.startsWith("/gracias")) return "gracias";
  return "tienda";
}
const code = () => decodeURIComponent(location.pathname.split("/")[2] || "");

// ---------- Bold ----------
let boldReady;
function loadBold() {
  if (!boldReady) boldReady = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://checkout.bold.co/library/boldPaymentButton.js";
    s.onload = () => res(); s.onerror = () => { boldReady = null; rej(new Error("No se pudo abrir Bold. Revisa tu conexión.")); };
    document.head.appendChild(s);
  });
  return boldReady;
}
async function pagar(payload, btn) {
  if (CONFIG.nequi && !payload.medio) { S.pay = payload; S.sheet = "pago"; sheet(); return; }
  if (btn) btn.disabled = true;
  try {
    const r = await api("/api/checkout", payload);
    if (r.nequi) { S.nequi = r; S.sheet = "nequi"; if (r.tipo === "tienda") { S.cart = {}; saveCart(); } else { S.flow = null; await cargarInvitacion(); } sheet(); if (btn) btn.disabled = false; render(); return; }
    await loadBold();
    const c = new window.BoldCheckout({ orderId: r.orderId, currency: r.currency, amount: r.amount, apiKey: r.apiKey,
      integritySignature: r.integritySignature, description: r.description, redirectionUrl: r.redirectionUrl, customerData: r.customerData });
    c.open();
  } catch (e) { toast(e.message); if (btn) btn.disabled = false; }
}

// ---------- tienda ----------
function cover(k) {
  return k === "libro1"
    ? `<img class="cover-img" src="/img/sinergia.jpg" alt="Portada de ${esc(P.libro1.nombre)}: ${esc(P.libro1.sub)}" width="720" height="1050">`
    : `<img class="cover-img" src="/img/anonimo.jpg" alt="Portada de ${esc(P.preventa.nombre)}" width="477" height="767">`;
}
function tienda() {
  return `
 <div class="ship">Envíos a Barranquilla desde ${cop(CONFIG.envios.bq.precio)} · Gratis desde ${cop(CONFIG.envioGratisDesde)}</div>
 <header class="top"><div class="w">
   <a class="brand" href="/">${esc(CONFIG.autor)}</a>
   <div class="links"><a href="#primero">Primer libro</a><a href="#preventa">Nuevo libro</a><a href="#autora">La autora</a><a href="#preguntas">Preguntas</a>
   <button class="cartbtn" data-open-cart>Carrito (<span class="num">${count()}</span>)</button></div>
 </div></header>
 <div class="hero light"><div class="w">
   <div>
     <span class="eyebrow">Nuevo poemario · Ya a la venta</span><h1>De: Anónimo,<br>Para: Hipotético</h1>
     <p class="lead">¿Quiénes somos en la memoria de quienes nos han amado? El nuevo poemario ya está a la venta, y si aún no lo tienes, también puedes empezar por el primero.</p>
     <p class="award">Autora dos veces ganadora del Premio Distrital de Poesía</p>
     ${dias > 0 ? `<p class="count"><b class="num">${dias}</b><span>días para<br>el lanzamiento</span></p>` : ""}
     <div class="cta"><a class="btn" href="#preventa">Comprar el segundo libro</a><a class="btn alt" href="#primero">Comprar el primero</a></div>
   </div>
   <div class="hero-art"><img src="/img/candelabro.png" alt="Candelabro con mangos, limones y velas, ilustración de la portada de ${esc(P.preventa.nombre)}" width="848" height="1000"></div>
 </div></div>

 <section class="band" id="primero"><div class="w split">
   ${cover("libro1")}
   <div><span class="eyebrow">${P.libro1.tipo}</span><h2>${esc(P.libro1.nombre)}</h2>
   <p class="sub2">${esc(P.libro1.sub)}</p>
   <p class="copy">Nace de la necesidad de describir lo común como si se tratara de pinturas sobre un lienzo: una antología de sentimientos construida entre palabras, imágenes, recuerdos y percepciones. Sus textos se detienen en lo que suele pasar desapercibido: un gesto, una ausencia, una mirada, el color del cielo, el calor sobre la piel.</p>
   <p class="copy">Cada texto lleva como título un vocablo del idioma español. Algunas palabras han caído en el olvido; otras adquieren nuevos sentidos. Así, el libro se convierte en una suerte de diccionario literario donde las palabras no solo se definen: se sienten, se recuerdan y se resignifican.</p>
   <div class="price"><b class="num">${cop(precio("libro1", COD))}</b>${COD ? `<s class="num">${cop(precio("libro1", ""))}</s><span class="desc">Descuento especial</span>` : ""}</div>
   <div class="facts"><span>Antología · 2021</span><span>Con ilustraciones</span><span>Disponible ahora</span><span>Dedicatoria opcional</span></div>
   <div class="actions"><button class="btn" data-add="libro1">Agregar al carrito</button></div></div>
 </div></section>

 <section class="band river" id="preventa"><div class="w split">
   ${cover("preventa")}
   <div><span class="eyebrow">Ya a la venta</span><h2>${esc(P.preventa.nombre)}</h2>
   <p class="ask">¿Quiénes somos en la memoria de quienes nos han amado?</p>
   <p class="copy">Este poemario explora, con palabras, música y pintura, las identidades que construimos a través del amor, el tiempo, la ausencia y la extrañeza de lo presente. Lo anónimo es aquello que somos sin alcanzar a conocernos por completo. Lo hipotético habita en las imágenes que construimos de quienes amamos.</p>
   <div class="perks"><span class="eyebrow">Con tu compra</span><ul><li>Dedicatoria personalizada</li><li>Envío a domicilio</li></ul></div>
   <div class="price"><b class="num">${cop(precio("preventa", COD))}</b>${precio("preventa", COD) < P.preventa.despues ? `<s class="num">${cop(P.preventa.despues)}</s>` : ""}${COD ? `<span class="desc">Descuento especial</span>` : ""}</div>
   <div class="facts"><span>Disponible desde hoy</span><span>Poemario</span><span>Envío a domicilio</span></div>
   <div class="actions"><button class="btn" data-add="preventa">Comprar mi ejemplar</button></div></div>
 </div></section>

 <div class="combo"><div class="w">
   <div><span class="eyebrow">Combo</span><h2>Llévate los dos por ${cop(P.combo.precio)}</h2></div>
   <button class="btn" data-add="combo">Agregar los dos</button>
 </div></div>

 ${CONFIG.playlist ? `<section class="band sonido" id="sonido"><div class="w split">
   <div><span class="eyebrow">Playlist</span><h2>¿Cómo sonaría?</h2>
   <p class="copy">Siempre he escrito como si fueran canciones. Desde mi primer libro, con la misma energía, con las mismas ganas de que una línea se te quede pegada. Así que cuando terminé este, mi segundo libro, me pregunté: ¿cómo sonaría?</p>
   <p class="copy">Estos son sus parientes. Unos los escuché en paralelo mientras lo escribía, y otros les encontré su familiaridad ahora, ya con el libro terminado. Se encuentran con él en lugares muy humanos: en lo que sienten, en lo que dicen y en lo que dejan sin decir.</p></div>
   <iframe class="spot" title="Playlist De: Anónimo, Para: Hipotético en Spotify" src="https://open.spotify.com/embed/playlist/${CONFIG.playlist}?utm_source=generator&theme=0" height="452" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe>
 </div></section>` : ""}
 <section class="band" id="envios"><div class="w">
   <h2 style="font-size:clamp(2rem,4.5vw,3.1rem)">Envíos</h2>
   <div class="rates">
     <div><b class="num">${cop(CONFIG.envios.bq.precio)}</b>Barranquilla, ${CONFIG.envios.bq.tiempo}</div>
     <div><b class="num">${cop(CONFIG.envios.co.precio)}</b>Resto de Colombia, ${CONFIG.envios.co.tiempo}</div>
     <div><b>Gratis</b>En pedidos desde ${cop(CONFIG.envioGratisDesde)}</div>
   </div>
 </div></section>
 <section class="band author" id="autora"><div class="w split">
   <img class="photo" src="/img/ana.jpg" alt="Retrato de ${esc(CONFIG.autor)}" width="900" height="1350">
   <div><span class="eyebrow">Sobre la autora</span><h2>${esc(CONFIG.autor)}</h2>
   <p class="copy">Barranquillera y artista en todas sus formas, explora la escritura, la pintura y lo audiovisual. Comunicadora social y periodista, dos veces ganadora del Premio Distrital de Poesía, forja un universo creativo con los hilos de la contemplación cotidiana, plasmando con arte una mirada despierta ante la vida.</p>
   <p class="copy">Autora de <i>Sinergia dicotómica: Antología de sentimientos</i> (2021), creó también el podcast <i>Notas de voz al atardecer</i> y dirige Festivia, un espacio para transformar su creatividad en productos, piezas, ideas y proyectos que extienden ese universo más allá de las palabras.</p>
   <div class="actions"><a class="btn alt" href="https://www.instagram.com/anamdrago/" target="_blank" rel="noopener">@anamdrago</a><a class="btn alt" href="https://www.instagram.com/festiviashop/" target="_blank" rel="noopener">@festiviashop</a>${CONFIG.podcast ? `<a class="btn alt" href="${esc(CONFIG.podcast)}" target="_blank" rel="noopener">Escuchar el podcast</a>` : ""}</div></div>
 </div></section>
 <section class="band" id="preguntas"><div class="w split">
   <div><h2>Preguntas frecuentes</h2></div>
   <div class="faq">
    <details><summary>¿Cuándo llega mi libro?</summary><p>${esc(P.preventa.nombre)} ya está a la venta y se envía después de confirmar tu pago. En Barranquilla llegan en ${CONFIG.envios.bq.tiempo} y al resto de Colombia en ${CONFIG.envios.co.tiempo}.</p></details>
    <details><summary>¿Cuánto cuesta el envío?</summary><p>${cop(CONFIG.envios.bq.precio)} en Barranquilla y ${cop(CONFIG.envios.co.precio)} al resto de Colombia. Es gratis en pedidos desde ${cop(CONFIG.envioGratisDesde)}.</p></details>
    <details><summary>¿Cómo puedo pagar?</summary><p>Con Nequi, PSE, Botón Bancolombia, QR Bre-B o tarjeta, a través de Bold. El pago se confirma solo: no tienes que enviar comprobante.</p></details>
    <details><summary>¿Puedo regalarlo?</summary><p>Sí. Al pagar, marca "Es para regalo" y escribe el mensaje para la tarjeta. También puedes pedir una dedicatoria.</p></details>
   </div>
 </div></section>
 <section class="band aviso light" id="avisame"><div class="w split">
   <div><span class="eyebrow">Quédate cerca</span><h2>Déjame tus datos</h2><p class="copy">Te aviso cuando salga el libro, de nuevas presentaciones y de lo próximo que escriba.</p></div>
   ${S.avisado ? `<div class="form done"><h2>¡Listo!</h2><p>Te escribo apenas haya novedades.</p></div>` : `<form class="form" id="aviso" novalidate>
    <div class="f"><label for="a-n">Nombre</label><input id="a-n" name="nombre" autocomplete="name"></div>
    <div class="f"><label for="a-t">WhatsApp</label><input id="a-t" name="celular" inputmode="tel" autocomplete="tel"></div>
    ${CHK}
    <p class="err" id="a-err" hidden></p>
    <button class="btn">Avísame</button></form>`}
 </div></section>
 <section class="apoyos sutil" aria-label="Con el apoyo de"><div class="w"><span class="eyebrow">Con el apoyo de</span>
  <img src="/img/logo-alcaldia.png" alt="Alcaldía de Barranquilla" style="height:30px" width="136" height="30">
  <img src="/img/logo-estimulos.png" alt="Sistema Distrital de Estímulos" style="height:28px" width="169" height="28">
  <img src="/img/logo-festivia-negro.png" alt="Festivia" style="height:38px" width="65" height="38">
 </div></section>
 ${footer()}`;
}
function footer() {
  return `<footer><div class="w"><span>© 2026 ${esc(CONFIG.autor)} · WhatsApp <a href="https://www.instagram.com/${CONFIG.instagramContacto}/" target="_blank" rel="noopener">@${CONFIG.instagramContacto}</a></span>
   <span class="legal-links"><button type="button" data-legal="terminos">Términos de compra</button><button type="button" data-legal="datos">Tratamiento de datos</button><button type="button" data-legal="envios">Política de envíos</button></span></div></footer>`;
}

// ---------- invitación ----------
function apoyos() {
  return `<section class="apoyos" aria-label="Apoyan"><div class="w"><div class="inst"><img src="/img/logo-alcaldia.png" alt="Alcaldía de Barranquilla" style="height:32px" width="145" height="32"><img src="/img/logo-estimulos.png" alt="Sistema Distrital de Estímulos" style="height:30px" width="181" height="30"></div><span class="eyebrow">Apoyan</span>
  <img src="/img/logo-festivia.png" alt="Festivia" style="height:44px" width="75" height="44">
  <img src="/img/logo-clena.png" alt="Clena" style="height:26px" width="117" height="26">
  <img src="/img/logo-cuchara.png" alt="La Cuchara Colorá" style="height:54px" width="73" height="54">
  <img src="/img/logo-escenarium.png" alt="Escenarium Event Solutions" style="height:46px" width="54" height="46">
  <img src="/img/logo-baqreads.png" alt="Baqreads" style="height:28px" width="87" height="28">
  <img src="/img/logo-chachara.png" alt="La Cháchara" style="height:38px" width="101" height="38">
 </div></section>`;
}
function gcal() {
  const f = d => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent("Lanzamiento de " + P.preventa.nombre) + "&dates=" + f(E.fechaISO) + "/" + f(E.finISO) + "&location=" + encodeURIComponent(E.lugar + ", " + E.direccion) + "&details=" + encodeURIComponent("Tu asistencia está confirmada. Válida para 1 persona. Código de vestimenta sugerido: " + E.vestimenta + ".");
}
const eventoPaso = () => hoyBog() > E.fechaISO.slice(0, 10);
function eventoCerrado(g) {
  return `<div class="invite light"><div class="w"><div class="card"><img class="orn" src="/img/limon.png" alt="">
   ${g ? `<p class="for">Para <b>${esc(g.nombre)}</b></p>` : ""}
   <h1>El lanzamiento ya pasó y fue muy lindo</h1>
   <p class="exp">El ${E.fecha.toLowerCase()} celebramos juntos la llegada de ${esc(P.preventa.nombre)}. Gracias por ser parte de esta noche y de este poemario. 🤍</p>
   <p class="exp">Mira las fotos, los videos y todo lo que viene en mi Instagram.</p>
   <div class="cta" style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:18px"><a class="btn" href="https://www.instagram.com/anamdrago/" target="_blank" rel="noopener">Ver en Instagram @anamdrago</a><a class="btn alt" href="/#preventa">Comprar el libro</a></div>
  </div></div></div>`;
}
function invitacion() {
  const g = S.guest, info = S.info;
  if (eventoPaso()) return eventoCerrado(g);
  if (!g) return `<div class="invite light"><div class="w"><div class="card"><span class="eyebrow">Invitación</span><h1>${S.info === false ? "No encontramos esta invitación" : "Cargando…"}</h1>${S.info === false ? `<p style="margin-top:16px">Revisa el enlace que te llegó.</p>` : ""}</div></div></div>`;
  const V = E.cuposVisibles || E.cupos, l = esCort(g) ? 1 : info.libres, conf = E.cupos - info.libres;
  const oc = Math.min(V, conf), lV = Math.max(0, V - conf);
  const seats = Array.from({ length: V }, (_, i) => `<div class="seat ${i < oc ? "t" : ""}"></div>`).join("");
  return `<div class="invite light"><div class="w">
  <div class="card"><img class="orn" src="/img/limon.png" alt="">
   <p class="for">Para <b>${esc(g.nombre)}</b></p>
   <h1>Lanzamiento de ${esc(P.preventa.nombre)}</h1>
   <p class="exp">Una experiencia para habitar el universo de este poemario, que explora con palabras, música y pintura quiénes somos en la memoria de quienes nos han amado. Una noche para conocer de cerca cómo nació y celebrar que hoy existe.</p>
   <div class="when"><b>${E.fecha}, ${E.hora}</b><span>${esc(E.lugar)}</span><span class="small">${esc(E.direccion)}</span><span>Válida para 1 persona</span></div>
   <div class="dress"><span class="eyebrow">Código de vestimenta sugerido</span><div class="sw"><i style="background:linear-gradient(135deg,#e9ecef,#a9b0b6 55%,#eef0f2)"></i><i style="background:#efe6d2"></i><i style="background:#1f1d1b"></i></div><span>Plateado, crema y negro</span></div>
   <p class="rsvpby">Confirma antes del ${E.limite}</p>
   ${esCort(g) ? "" : `<div class="seats" role="img" aria-label="${oc} de ${V} cupos confirmados">${seats}</div>
   <p class="left num">${l === 0 ? `Los ${V} cupos están confirmados` : lV === 0 ? "Últimos cupos disponibles" : lV === 1 ? "Queda 1 cupo" : `Quedan ${lV} de ${V} cupos`}</p>`}
  </div>
  ${tarjeta(g, l)}
 </div></div>${apoyos()}`;
}
const opt = (name, v, t, p, c) => `<label class="opt"><input type="radio" name="${name}" value="${v}" ${c ? "checked" : ""}><span>${t}<b class="num">${p}</b></span></label>`;
function verif(v) {
  const txt = `Hola, Ana María ✨ Te envío el comprobante de mi transferencia por ${cop(v.total)} (pedido ${v.id}).`;
  return `<div class="form done"><span class="eyebrow">Pago en verificación</span><h2>¡Recibí tu confirmación!</h2>
   <p>Transfiere <b class="num">${cop(v.total)}</b> por Bre-B a la llave <b class="num">${CONFIG.breb}</b> (${esc(CONFIG.brebNombre)}) y envíame el comprobante. Cuando verifique tu pago, tu cupo queda confirmado y aquí aparece tu pase con el código QR.</p>
   <a class="btn wa" href="${wa(CONFIG.waPagos, txt)}" target="_blank" rel="noopener">Enviar comprobante por WhatsApp</a></div>`;
}
function libroCard(g, cta) {
  return `<div class="libcard"><img src="/img/anonimo.jpg" alt="Portada de ${esc(P.preventa.nombre)}"><div>
   <span class="eyebrow">Reserva tu libro</span><b>${esc(P.preventa.nombre)}</b>
   <span class="num"><s>${cop(P.preventa.despues)}</s> ${cop(P.preventa.precio)} <small class="lanz">Precio de lanzamiento</small></span>
   <span class="small">Te lo entrego esa noche, en tus manos.</span></div>${cta || ""}</div>`;
}
function tarjeta(g, l) {
  const n = esc(first(g));
  if (g.estado === "confirmado" && isApa(g) && S.flow === "apartar") return `<form class="form" id="apartar" novalidate><span class="eyebrow">Tu libro para esa noche</span><h2>Aparta tu ejemplar</h2>
   <p>Lo pagas ahora y te lo entrego la noche del lanzamiento.</p>
   <div class="row2"><div class="f"><label for="y-e">Correo</label><input id="y-e" name="correo" type="email" autocomplete="email" value="${esc(g.correo)}"></div>
   <div class="f"><label for="y-t">Celular</label><input id="y-t" name="celular" inputmode="tel" autocomplete="tel" value="${esc(g.celular)}"></div></div>
   <div class="f"><span style="font-weight:600;font-size:.92rem">Tu libro</span>${opt("extra", "preventa", `${esc(P.preventa.nombre)}<small class="lanz">Precio de lanzamiento</small>`, `<s>${cop(P.preventa.despues)}</s> ${cop(P.preventa.precio)}`, true)}${opt("extra", "combo", esc(P.combo.nombre), cop(P.combo.precio))}</div>
   ${CHK}<p class="err" id="y-err" hidden></p>
   <button class="btn">Pagar y apartar mi libro</button>
   <button type="button" class="btn alt" data-rsvp="volver">Volver</button></form>`;
  if (g.estado === "confirmado") return `<div class="form done"><span class="eyebrow">Asistencia confirmada</span><h2>Te espero${n ? ", " + n : ""}</h2>
   <p class="thanks">Gracias por acompañarme en este momento tan significativo para mí. Que vengas a encontrarte con este libro, con sus palabras, su música y sus pinturas, lo hace todavía más real.</p>
   <div class="pase">${qrSvg(location.origin + "/i/" + g.code)}<div><span class="eyebrow">Tu pase</span><b>${esc(g.nombre)}</b><span>${E.fecha}, ${E.hora}</span><span>${esc(E.lugar)}</span>${libroPagado(g) ? `<span class="cod">Tu ejemplar de ${esc(g.libro)} te espera esa noche</span>` : isReg(g) ? `<span class="cod">Con este pase reclamas esa noche tu ejemplar de cortesía · <b>${codLibro(g)}</b></span>` : isEsp(g) ? "" : `<span class="cod">Tu ejemplar te espera esa noche</span>`}</div></div>
   ${isApa(g) ? (S.info && S.info.verificando ? `<p class="hint">Tu pago por Bre-B del libro está en verificación. Cuando lo confirme, tu ejemplar queda apartado.</p>` : libroCard(g, `<button class="btn" data-rsvp="apartar">Reservar mi libro</button>`)) : ""}
   <p class="note">Muestra este pase al llegar. El ${E.reconfirmar} te llega un recordatorio por WhatsApp.</p>
   <p class="firma">Con cariño, ${esc(CONFIG.firma || "Ana María")}</p>
   ${CONFIG.playlist ? `<div class="spotbox"><span class="eyebrow">Mientras llega la noche</span><p>Así suena el libro. Esta es la música que acompañará el lanzamiento.</p><iframe class="spot" title="Playlist del lanzamiento en Spotify" src="https://open.spotify.com/embed/playlist/${CONFIG.playlist}?utm_source=generator&theme=0" height="152" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe></div>` : ""}
   <a class="btn alt" href="${gcal()}" target="_blank" rel="noopener">Agregar a mi calendario</a>
   ${g.reconfirmado ? `<p class="hint">Reconfirmaste tu asistencia. ¡Nos vemos!</p>` : Date.now() < new Date(E.fechaISO).getTime() - 3 * 864e5 ? ""
      : `<div class="gate"><p><b>¿Nos vemos en el lanzamiento?</b></p>
     <button class="btn" data-rsvp="reconfirmar">Sí, ahí estaré</button><button class="btn alt" data-rsvp="${S.confirm === "cancelar" ? "cancelar" : "pre-cancelar"}">${S.confirm === "cancelar" ? "¿Seguro? Liberar mi lugar" : "Ya no puedo ir"}</button></div>`}</div>`;
  if (g.estado === "cancelo") return `<div class="form done"><h2>Liberaste tu lugar</h2><p>Gracias por avisar.${isEsp(g) || !g.libro ? "" : " Te escribimos para coordinar la entrega de tu libro."}</p></div>`;
  if (g.estado === "no-asiste") {
    if (isEsp(g)) return `<div class="form done"><h2>Gracias por avisar</h2><p>Te vamos a extrañar. Si cambias de opinión, aún puedes confirmar.</p><button class="btn alt" data-rsvp="reabrir">Cambié de opinión, quiero asistir</button></div>`;
    if (g.libro) return `<div class="form done"><span class="eyebrow">Libro apartado</span><h2>Gracias${n ? ", " + n : ""}</h2><p>Tu ejemplar de ${esc(g.libro)} quedó pagado. Te escribimos para coordinar la entrega en Barranquilla.</p></div>`;
    return `<form class="form" id="nolibro" novalidate><span class="eyebrow">Gracias por avisar</span><h2>Llévate el libro de todas formas</h2>
   <p>Como invitado, puedes apartarlo y recogerlo en Barranquilla sin pagar envío.</p>
   <div class="row2"><div class="f"><label for="x-e">Correo</label><input id="x-e" name="correo" type="email" autocomplete="email" value="${esc(g.correo)}"></div>
   <div class="f"><label for="x-t">Celular</label><input id="x-t" name="celular" inputmode="tel" autocomplete="tel" value="${esc(g.celular)}"></div></div>
   <div class="f"><span style="font-weight:500;font-size:.9rem">Tu libro</span>${opt("extra", "preventa", `${esc(P.preventa.nombre)}<small class="lanz">Precio de lanzamiento</small>`, `<s>${cop(P.preventa.despues)}</s> ${cop(P.preventa.precio)}`, true)}${opt("extra", "combo", esc(P.combo.nombre), cop(P.combo.precio))}</div>
   <div class="f"><span style="font-weight:500;font-size:.9rem">Entrega</span>${opt("entrega", "recoger", "Recoger en Barranquilla", "Sin envío", true)}${opt("entrega", "domicilio", "Envío a domicilio", "Según tu ciudad")}</div>
   ${CHK}<p class="err" id="x-err" hidden></p>
   <button class="btn">Apartar mi libro</button>
   <button type="button" class="btn alt" data-rsvp="reabrir">Cambié de opinión, quiero asistir</button></form>`;
  }
  if (S.info && S.info.verificando && g.estado !== "confirmado") return verif(S.info.verificando);
  if (l === 0) {
    if (g.estado === "espera") return `<div class="form done"><span class="eyebrow">Lista de espera</span><h2>Eres el número ${S.info.posicion || 1} de la lista</h2><p>Si alguien libera su cupo, te escribimos para que confirmes.</p></div>`;
    return `<div class="form done"><h2>Los ${E.cuposVisibles || E.cupos} cupos se llenaron</h2><p>Puedes quedar en la lista de espera. Si alguien no puede ir, te avisamos.</p>
   <button class="btn" data-rsvp="espera">Anotarme en la lista de espera</button><button class="btn alt" data-rsvp="no">No podré ir</button></div>`;
  }
  if (S.flow !== "si") return `<div class="form done">${g.estado === "espera" ? `<span class="eyebrow">Se liberó un cupo</span>` : ""}<h2>¿Asistirás?</h2>
   <p>${isEsp(g) ? "Confirma tu asistencia para apartar tu lugar." : `Tu cupo queda confirmado cuando apartas tu ejemplar de ${esc(P.preventa.nombre)}. Lo recoges ese día, sin costo de envío.`}</p>
   <button class="btn pink" data-rsvp="si">Sí, asistiré</button><button class="btn alt" data-rsvp="no">No podré ir</button>
   ${isApa(g) ? libroCard(g, `<button class="btn alt" data-rsvp="si-libro">Asistir y reservar mi libro</button>`) : ""}</div>`;
  return `<form class="form" id="rsvp" novalidate><h2>Confirma tu asistencia</h2>
   <div class="row2"><div class="f"><label for="r-e">Correo</label><input id="r-e" name="correo" type="email" required autocomplete="email" value="${esc(g.correo)}"></div>
   <div class="f"><label for="r-t">Celular</label><input id="r-t" name="celular" inputmode="tel" required autocomplete="tel" value="${esc(g.celular)}"></div></div>
   ${isApa(g) ? `${libroCard(g)}<div class="f"><span style="font-weight:600;font-size:.92rem">¿Quieres reservar tu libro?</span>${opt("extra", "preventa", `${esc(P.preventa.nombre)}<small class="lanz">Precio de lanzamiento</small>`, `<s>${cop(P.preventa.despues)}</s> ${cop(P.preventa.precio)}`, S.conLibro)}${opt("extra", "combo", esc(P.combo.nombre), cop(P.combo.precio))}${opt("extra", "solo", "Por ahora solo mi asistencia", "", !S.conLibro)}</div>` : ""}
   ${isEsp(g) ? "" : `<div class="f"><span style="font-weight:600;font-size:.92rem">Tu libro</span>${opt("extra", "preventa", `${esc(P.preventa.nombre)}<small class="lanz">Precio de lanzamiento</small>`, `<s>${cop(P.preventa.despues)}</s> ${cop(P.preventa.precio)}`, true)}${opt("extra", "combo", esc(P.combo.nombre), cop(P.combo.precio))}</div>`}
   ${CHK}<p class="err" id="r-err" hidden></p>
   <button class="btn pink" id="r-go">${isApa(g) ? (S.conLibro ? "Confirmar y reservar mi libro" : "Confirmar mi asistencia") : isEsp(g) ? "Confirmar mi asistencia" : "Pagar y confirmar"}</button>
   <button type="button" class="btn alt" data-rsvp="volver">Volver</button>
   <p class="note">Al confirmar te comprometes a asistir${esCort(g) ? "" : `: son solo ${E.cuposVisibles || E.cupos} cupos`}.</p></form>`;
}
function recordar(g) {
  const n = first(g), link = location.origin + "/i/" + g.code, F = CONFIG.firma || "Ana María";
  return `Hola, ${n} ✨ ¡Qué alegría que me acompañes! 🤍

Para que tu lugar quede apartado a tu nombre, solo falta que lo confirmes en tu invitación personal 👇
${link}

Los cupos se asignan en el orden en que se confirman ahí, y quiero estar segura de que el tuyo quede guardado.

Con cariño,
${F}`;
}
function msg(g) {
  const m = msg0(g);
  // Las invitaciones nuevas (aún sin enviar) llevan la revelación de la portada después del saludo.
  if (!m || !CONFIG.portadaReel || g.estado !== "sin-respuesta" || (g.enviados || {}).invitacion || m.includes(CONFIG.portadaReel)) return m;
  const i = m.indexOf("\n\n"), extra = `Por fin puedes conocer la portada de mi libro 🤍 Te la revelo aquí:\n${CONFIG.portadaReel}`;
  return i < 0 ? m + "\n\n" + extra : m.slice(0, i) + "\n\n" + extra + m.slice(i);
}
function msg0(g) {
  const n = first(g), link = location.origin + "/i/" + g.code, F = CONFIG.firma || "Ana María";
  const libro = `*${P.preventa.nombre}*`, cuando = `🕯️ ${E.fecha}, ${E.hora}`, donde = `📍 ${E.lugar}`;
  const abre = "Te preparé una invitación personal: ahí están todos los detalles de la noche y puedes confirmar tu asistencia 👇";
  const cupos = "Los cupos son pocos y se apartan en el orden en que se confirman en la invitación.";
  if (g.mensaje && g.estado === "sin-respuesta") return g.mensaje.split("{link}").join(link);
  if (g.estado === "sin-respuesta" && diaLimite()) {
    const portada = CONFIG.portadaReel ? `Por fin puedes conocer la portada de mi libro 🤍 Te la revelo aquí:
${CONFIG.portadaReel}

` : "";
    if (isSim(g)) return `Hola, ${n} ✨

${portada}Sigo soñando con que exista la posibilidad de que me acompañes en el lanzamiento de ${libro}. Te aprecio mucho y me encantaría que estuvieras presente.

Hoy es el día para confirmar. Si puedes estar, aparta tu lugar en tu invitación 👇
${link}

Con cariño,
${F}`;
    if (isReg(g)) return `Hola, ${n} ✨

${portada}Te recuerdo que hoy es el día para confirmar tu asistencia al lanzamiento de ${libro}. Hazlo en tu invitación: ahí se genera tu pase con código QR, con el que esa noche reclamas tu ejemplar de cortesía 📖 👇
${link}

Con cariño,
${F}`;
    if (g.flex) return `Hola, ${n} ✨

${portada}¡Qué emoción saber que vas a estar conmigo en el lanzamiento de ${libro}! Ya cuento contigo 🤍

Hoy es el día para confirmar en tu invitación: al apartar tu ejemplar se genera tu código QR de entrada y tu cupo queda separado a tu nombre 👇
${link}

Si hoy se te complica hacer el pago, escríbeme y te espero un poquito más. Lo importante es que separes tu cupo para que puedas disfrutar la experiencia ✨

Con cariño,
${F}`;
    return `Hola, ${n} ✨

${portada}Te recuerdo que hoy es el día para confirmar tu asistencia al lanzamiento de ${libro}. Hazlo en tu invitación: ahí se te genera tu código QR de entrada, se aparta tu ${isEsp(g) ? "cupo" : "ejemplar"} y ya tienes todo para vivir la experiencia esa noche 👇
${link}

Y si no puedes acompañarme, cuéntame igual para pasarle tu cupo a otra persona 🤍

Con cariño,
${F}`;
  }
  if (g.estado === "sin-respuesta" && isSim(g)) return `Hola, ${n} ✨

Te envío esta invitación soñando con que exista la posibilidad de que estés. Te aprecio mucho y me encantaría que estuvieras presente en el lanzamiento de mi nuevo poemario, ${libro}.

${abre}
${link}

Con cariño,
${F}`;
  if (g.estado === "sin-respuesta" && isReg(g)) return `Hola, ${n} ✨

Quiero que seas parte de una noche muy especial para mí: el lanzamiento de mi nuevo poemario, ${libro}.

Esa noche te espera un ejemplar de cortesía 📖 Lo reclamas en el evento con tu código *${codLibro(g)}*

${abre}
${link}

Con cariño,
${F}`;
  if (g.estado === "sin-respuesta") return `Hola, ${n} ✨

Quiero que seas parte de una noche muy especial para mí: el lanzamiento de mi nuevo poemario, ${libro}.

${abre}
${link}

${cupos} Me encantaría verte ahí.

Con cariño,
${F}`;
  if (g.estado === "confirmado" && !g.reconfirmado) return `Hola, ${n} 🕯️

_«También somos anónimos para nosotros mismos e hipotéticos para los demás.»_

El ${E.fecha.toLowerCase()} a las ${E.hora} nos encontramos para habitar juntos el universo de ${libro}, y tu lugar ya te espera.

${donde}
   ${E.direccion}
✨ Código de vestimenta sugerido: ${E.vestimenta}
${isReg(g) ? `📖 Con tu código *${codLibro(g)}* reclamas esa noche tu ejemplar de cortesía
` : ""}🎟️ Tu pase de entrada con código QR está en tu invitación.

Cuéntame que vienes con un toque aquí 👇
${link}

Te espero,
${F}`;
  if (g.estado === "confirmado") return `Hola, ${n} 🕯️

Todo está listo para encontrarnos el ${E.fecha.toLowerCase()} a las ${E.hora} en la ${E.lugar} (${E.direccion}).

✨ Código de vestimenta sugerido: ${E.vestimenta}

🎟️ Tu pase de entrada está en tu invitación: ${link}

Gracias por acompañarme en este momento tan significativo para mí. Nos vemos muy pronto.

${F}`;
  if (g.estado === "espera") return `Hola, ${n} ✨

Se liberó un lugar para el lanzamiento de ${libro} y pensé en ti.

${cuando}
${donde}

Si quieres tomarlo, confírmalo aquí antes de que vuele 👇
${link}

Con cariño,
${F}`;
  if (g.estado === "cancelo" && g.libro && !isEsp(g)) return `Hola, ${n}. Qué pena que no puedas acompañarme esa noche, te voy a extrañar.

Tu ejemplar ya está separado para ti 📖 ¿Cuándo te queda bien recogerlo?

${F}`;
  if (g.estado === "no-asiste" && g.libro && !isEsp(g)) return `Hola, ${n} 📖

Tu ejemplar de *${g.libro}* ya está listo y te espera. ¿Cuándo te queda bien recogerlo?

Gracias por estar cerca de este libro.
${F}`;
  return "";
}

// ---------- panel ----------
const MAPA = [
  ["pg", "Confirmados que pagaron"], ["ok", "Confirmados sin pago"], ["si", "Dijeron sí, sin confirmar"], ["mt", "Pidieron más tiempo"],
  ["ne", "Sin enviar invitación"], ["sr", "Enviada, sin respuesta"], ["eq", "Cortesía · equipo"], ["fam", "Cortesía · familia"]
];
const pagado = g => g.estado === "confirmado" && !esCort(g) && (g.tipo === "compra" || g.tipo === "simbolica" || libroPagado(g));
function catMapa(g) {
  if (g.estado === "no-asiste" || g.estado === "cancelo") return null;
  if (esCort(g)) return g.equipo ? "eq" : "fam";
  if (g.estado === "confirmado") return pagado(g) ? "pg" : "ok";
  if (g.mas_tiempo) return "mt";
  if (g.flex) return "si";
  if (!(g.enviados || {}).invitacion) return "ne";
  return "sr";
}
function mapa(all) {
  const by = {}; MAPA.forEach(([k]) => by[k] = []);
  all.forEach(g => { const k = catMapa(g); if (k) by[k].push(g); });
  const seat = (k, g, pend) => `<i class="ms ${k}${pend ? " pend" : ""}" title="${esc(g.nombre)}"></i>`;
  const cort = [...by.eq, ...by.fam].sort((a, b) => (b.estado === "confirmado") - (a.estado === "confirmado"));
  const cortOver = cort.slice(10); cort.length = Math.min(cort.length, 10);
  const cortSeats = cort.map(g => seat(esCort(g) && g.equipo ? "eq" : "fam", g, g.estado !== "confirmado")).join("") + Array.from({ length: Math.max(0, 10 - cort.length) }, () => `<i class="ms"></i>`).join("");
  const venta = [...by.pg, ...by.ok, ...cortOver, ...by.mt, ...by.si, ...by.ne, ...by.sr];
  const ventaSeats = venta.slice(0, E.cupos).map(g => seat(catMapa(g), g, esCort(g) && g.estado !== "confirmado")).join("") + Array.from({ length: Math.max(0, E.cupos - venta.length) }, () => `<i class="ms"></i>`).join("");
  const extra = venta.slice(E.cupos);
  const libres = Math.max(0, E.cupos - venta.length);
  return `<div class="mapa">
  <div class="mrow"><span class="small">Cortesía · ${cort.length}/10</span><div class="mseats">${cortSeats}</div></div>
  <div class="mrow"><span class="small">Venta · ${Math.min(venta.length, E.cupos)}/${E.cupos}</span><div class="mseats">${ventaSeats}</div>
  ${extra.length ? `<div class="mseats over">${extra.map(g => seat(catMapa(g), g)).join("")}</div><p class="hint">Si todos confirman, te faltarían ${extra.length === 1 ? "1 cupo" : extra.length + " cupos"}: ${extra.map(g => esc(g.nombre)).join(", ")}.</p>` : `<p class="small" style="margin-top:6px">${libres === 1 ? "1 cupo libre" : libres + " cupos libres"} aunque todos confirmen.</p>`}</div>
  <div class="mleg">${MAPA.filter(([k]) => by[k].length).map(([k, t]) => `<div><i class="ms ${k}"></i><div><b>${t} · ${by[k].length}</b><span class="small">${by[k].map(g => esc(g.nombre.split(" · ")[0]) + (esCort(g) && g.estado !== "confirmado" ? " (sin confirmar)" : "")).join(", ")}</span></div></div>`).join("")}</div>
 </div>`;
}
const FILTROS = {
  "todos": ["Todos", () => true],
  "confirmado": ["Confirmados", g => g.estado === "confirmado"],
  "sipago": ["Dijeron sí, falta confirmar", g => g.estado === "sin-respuesta" && (g.flex || g.mas_tiempo)],
  "sinr": ["Sin responder", g => g.estado === "sin-respuesta" && !g.flex && !g.mas_tiempo],
  "noenv": ["Invitación sin enviar", g => g.estado === "sin-respuesta" && !(g.enviados || {}).invitacion],
  "espera": ["Lista de espera", g => g.estado === "espera"],
  "no": ["No asistirán", g => g.estado === "no-asiste" || g.estado === "cancelo"]
};
function filtros(all) {
  const f = FILTROS[S.filtro] ? S.filtro : "todos";
  return `<div class="fchips" role="group" aria-label="Filtrar invitados por situación">${Object.entries(FILTROS).map(([k, [t, fn]]) => { const n = all.filter(fn).length; return k !== "todos" && !n ? "" : `<button type="button" class="fchip ${k === f ? "on" : ""}" data-filtro="${k}" aria-pressed="${k === f}">${t} <span class="num">${n}</span></button>`; }).join("")}</div>`;
}
// --- Pase en imagen (PNG) para compartir por WhatsApp con su texto ---
const conLibro = g => g.tipo === "compra" || g.tipo === "simbolica" || isReg(g) || libroPagado(g);
const nombrePase = g => String(g.nombre || "").split(" · ")[0].trim();
const textoPase = g => `¡Hola, ${nombrePase(g).split(" ")[0]}! 🤍 Gracias por confirmar, me alegra mucho tenerte esta noche. Te dejo tu pase para la entrada${conLibro(g) ? " y reclamar tu libro" : ""}. Nos vemos a las ${E.hora} ✨`;
let candImg;
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
async function pasePng(g) {
  await document.fonts.load('italic 58px "Cormorant Garamond"').catch(() => {}); await document.fonts.load('60px "Cormorant Garamond"').catch(() => {}); await document.fonts.load('30px Jost').catch(() => {});
  candImg = candImg || await loadImg("/img/candelabro.png").catch(() => null);
  const W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
  x.fillStyle = "#fbfaf7"; x.fillRect(0, 0, W, H); x.textAlign = "center"; x.textBaseline = "top";
  if (candImg) { const h = 190, w = candImg.width * h / candImg.height; x.drawImage(candImg, (W - w) / 2, 80, w, h); }
  x.fillStyle = "#6f665e"; x.font = 'italic 500 64px "Cormorant Garamond", Georgia, serif'; x.fillText("De: Anónimo, Para: Hipotético", W / 2, 300);
  x.fillStyle = "#7b746d"; x.font = '500 24px Jost, sans-serif'; x.fillText("LANZAMIENTO · TU PASE DE ENTRADA", W / 2, 385);
  let fs = 66; const n = nombrePase(g); do { x.font = `500 ${fs}px "Cormorant Garamond", Georgia, serif`; fs -= 4; } while (x.measureText(n).width > 900 && fs > 30);
  x.fillStyle = "#3d3834"; x.fillText(n, W / 2, 425);
  const q = window.qrcode(0, "M"); q.addData(location.origin + "/i/" + g.code); q.make();
  const m = q.getModuleCount(), S = 440, cs = S / m, qx = (W - S) / 2, qy = 540;
  x.fillStyle = "#fff"; x.strokeStyle = "#c6cfd6"; x.lineWidth = 2; x.beginPath(); x.roundRect(qx - 26, qy - 26, S + 52, S + 52, 18); x.fill(); x.stroke();
  x.fillStyle = "#3d3834"; for (let r = 0; r < m; r++) for (let k = 0; k < m; k++) if (q.isDark(r, k)) x.fillRect(Math.floor(qx + k * cs), Math.floor(qy + r * cs), Math.ceil(cs), Math.ceil(cs));
  let y = 1045;
  if (conLibro(g)) { x.fillStyle = "#6f665e"; x.font = 'italic 500 42px "Cormorant Garamond", Georgia, serif'; x.fillText("Tu ejemplar te espera esta noche", W / 2, y); y += 70; } else y += 20;
  x.fillStyle = "#3d3834"; x.font = '400 30px Jost, sans-serif'; x.fillText(`${E.fecha} · ${E.hora}`, W / 2, y);
  x.fillStyle = "#7b746d"; x.font = '400 26px Jost, sans-serif'; x.fillText(E.lugar, W / 2, y + 46);
  return new Promise(ok => c.toBlob(ok, "image/png"));
}
window.pasePng = pasePng;
async function compartirPase(g) {
  const blob = await pasePng(g), name = "Pase " + nombrePase(g) + ".png", text = textoPase(g);
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return "share"; } catch (e) { if (e.name === "AbortError") return "cancel"; }
  }
  try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); } catch (e) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); }
  const w = wa(g.celular, text); if (w) window.open(w, "_blank", "noopener");
  return "copy";
}
// --- Libros por entregar ---
function porEntregar(invitados, pedidos) {
  const pag = code => pedidos.filter(o => o.invitado === code && o.pago === "aprobado");
  return invitados.filter(g => {
    const ps = pag(g.code), cort = isReg(g);
    if (!cort && !ps.length) return false;
    return true;
  }).map(g => {
    const ps = pag(g.code), e = g.enviados || {};
    const entregado = !!e.entregado || (ps.length && ps.every(o => o.estado === "Entregado"));
    return { g, cort: isReg(g) && !ps.length, entregado, dir: e.direccion || "" };
  }).sort((a, b) => a.entregado - b.entregado || String(a.g.nombre).localeCompare(String(b.g.nombre)));
}
const pedirDir = g => `¡Hola, ${String(g.nombre || "").split(" · ")[0].split(" ")[0]}! 🤍 Tengo tu ejemplar de ${P.preventa.nombre} listo para ti. ¿Me compartes tu dirección completa (barrio y ciudad) para hacértelo llegar? ✨`;
function entregas(invitados, pedidos) {
  const L = porEntregar(invitados, pedidos), pend = L.filter(x => !x.entregado);
  return `<div class="entregas"><p class="small">${pend.length ? `Te faltan <b>${pend.length}</b> libros por entregar · ${L.length - pend.length} entregados` : "Todos los libros están entregados ✓"}</p>
  ${pend.map(({ g, cort, dir }) => { const w = wa(g.celular, pedirDir(g)); return `<div class="ent">
   <div class="enth"><b>${esc(String(g.nombre).split(" · ")[0])}</b><span class="small">${cort ? "Cortesía" : "Pagado"}${g.estado !== "confirmado" ? " · no fue al evento" : ""}</span></div>
   <form class="entdir" data-dircode="${esc(g.code)}"><input name="direccion" placeholder="Dirección de envío" value="${esc(dir)}" aria-label="Dirección de ${esc(g.nombre)}"><button class="btn alt" type="submit">Guardar</button></form>
   <div class="gbtns">${w ? `<a class="btn wa" href="${w}" target="_blank" rel="noopener">Pedir dirección</a>` : ""}<button class="btn alt" data-entregado="${esc(g.code)}" data-on="1">Marcar entregado</button></div></div>`; }).join("")}
  ${L.length - pend.length ? `<details><summary>Entregados (${L.length - pend.length})</summary><p class="small">${L.filter(x => x.entregado).map(({ g }) => `${esc(String(g.nombre).split(" · ")[0])} <button class="lnk" data-entregado="${esc(g.code)}" data-on="0">deshacer</button>`).join(" · ")}</p></details>` : ""}</div>`;
}
function panel() {
  if (!S.admin) return `<div class="w panel"><form class="form login" id="login" novalidate><h2>Mi panel</h2>
    <div class="f"><label for="p-p">Contraseña</label><input id="p-p" name="pass" type="password" autocomplete="current-password"></div>
    <p class="err" id="p-err" hidden></p><button class="btn">Entrar</button></form></div>`;
  const { pedidos, invitados, avisos } = S.admin;
  const ok = pedidos.filter(o => o.pago === "aprobado");
  const ventas = ok.reduce((a, o) => a + o.total, 0);
  const pend = ok.filter(o => o.estado === "Por despachar").length;
  const all = [...invitados].sort((a, b) => (ORDEN[a.estado] ?? 9) - (ORDEN[b.estado] ?? 9) || (a.cupo || 0) - (b.cupo || 0) || String(a.espera_desde || a.creado).localeCompare(String(b.espera_desde || b.creado)));
  const conf = invitados.filter(x => x.estado === "confirmado" && !esCort(x)).length;
  const confEsp = invitados.filter(x => x.estado === "confirmado" && esCort(x)).length, totEsp = invitados.filter(esCort).length;
  const confVenta = invitados.filter(x => x.estado === "confirmado" && (x.tipo === "compra" || x.tipo === "simbolica")).length;
  const confLibre = invitados.filter(x => x.estado === "confirmado" && x.tipo === "libre").length;
  const noVan = invitados.filter(x => x.estado === "no-asiste" || x.estado === "cancelo").length;
  const sinr = all.filter(x => x.estado === "sin-respuesta").length;
  const porEnviar = all.filter(x => msg(x) && !enviado(x)).length;
  const esp = all.filter(x => x.estado === "espera"), l = E.cupos - conf;
  const tablaPedidos = arr => `<div class="tw"><table><thead><tr><th>Pedido</th><th>Cliente</th><th>Enviar a</th><th>Libros</th><th>Total</th><th>Estado</th></tr></thead><tbody> ${arr.map(o => `<tr><td class="num"><b>${esc(o.id)}</b><div class="small">${fecha(o.creado)}</div>${o.pago === "verificar" ? `<span class="chip wait">Transferencia por verificar</span><div class="vbtns"><button class="btn" data-ver="${esc(o.id)}" data-ok="1">Ya me llegó</button><button class="lnk" data-ver="${esc(o.id)}" data-ok="0">${S.confirm === "nover-" + o.id ? "¿Seguro? No llegó" : "No llegó"}</button></div>` : o.pago !== "aprobado" ? `<span class="chip ${o.pago === "pendiente" ? "wait" : "alert"}">${o.pago === "pendiente" ? "Pago sin completar" : "Pago " + esc(o.pago)}</span>` : ""}</td> <td>${esc(o.nombre)}<div class="small">${esc(o.celular)}<br>${esc(o.correo)}</div></td> <td>${esc(o.direccion)}<div class="small">${esc(o.ciudad)}</div></td> <td>${(o.items || []).map(i => `${i.q} × ${esc(P[i.id]?.nombre || i.id)}`).join("<br>")}${o.regalo ? `<div class="small">Regalo para ${esc(o.regalo.para || "—")}${o.regalo.tarjeta ? `: "${esc(o.regalo.tarjeta)}"` : ""}</div>` : ""}${o.dedicatoria ? `<div class="small">Dedicatoria: ${esc(o.dedicatoria)}</div>` : ""}${o.nota ? `<div class="small"><b>${esc(o.nota)}</b></div>` : ""}</td> <td class="num">${cop(o.total)}${o.pago === "aprobado" ? `<div class="small">${o.bold_tx === "nequi" ? "Nequi" : o.bold_tx === "fuera-del-sitio" ? "Registrado a mano" : "Bold"}</div>` : ""}</td> <td>${o.pago === "aprobado" && o.bold_tx === "fuera-del-sitio" ? `<button class="lnk" data-anular="${esc(o.id)}">${S.confirm === "an-" + o.id ? "¿Confirmas? Anular este pago" : "Anular (registrado por error)"}</button><br>` : ""}${o.pago === "aprobado" ? `<select aria-label="Estado del pedido ${esc(o.id)}" data-estado="${esc(o.id)}">${ESTADOS.map(s => `<option ${s === o.estado ? "selected" : ""}>${s}</option>`).join("")}</select>` : "—"}</td></tr>`).join("")} </tbody></table></div>`;
  const pendientes = pedidos.filter(o => o.pago === "verificar" || (o.pago === "aprobado" && ["Por despachar", "Por recoger"].includes(o.estado) && o.tipo === "tienda"));
  const porRecoger = ok.filter(o => o.tipo === "tienda" && o.estado === "Por recoger").length;
  const verif = pedidos.filter(o => o.pago === "verificar").length;
  const fecha = d => new Date(d).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
  return `<div class="w panel"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><h1>Mi panel</h1><span><button class="btn alt" data-probaraviso>Probar aviso por correo</button> <button class="btn alt" data-reload>Actualizar</button> <button class="btn alt" data-logout>Salir</button></span></div>
 ${pedidos.some(o => o.pago === "verificar") ? `<p class="hint">${(n => n === 1 ? "Tienes 1 transferencia" : `Tienes ${n} transferencias`)(pedidos.filter(o => o.pago === "verificar").length)} por Bre-B por verificar. Revisa tu Nequi y márcalas abajo, en Pedidos.</p>` : ""}
 <div class="kpis num">
  <div><b>${cop(ventas)}</b><span>Ventas</span></div>
  <div><b>${ok.length}</b><span>Pedidos pagados</span></div>
  <div><b>${pend}</b><span>Por despachar</span></div>
  <div><b>${porRecoger}</b><span>Por entregar en persona</span></div>
  <div><b>${porEntregar(invitados, pedidos).filter(x => !x.entregado).length}</b><span>Libros del lanzamiento por entregar</span></div>
  <div><b>${verif}</b><span>Transferencias por verificar</span></div>
 </div>

 <h2>Pedidos pendientes</h2>
 ${pendientes.length ? tablaPedidos(pendientes) : `<p class="empty">No tienes pedidos pendientes 🎉</p>`}

 <h2>Libros por entregar</h2>
 ${entregas(invitados, pedidos)}


 <h2>Todos los pedidos</h2>
 ${pedidos.length ? tablaPedidos(pedidos) : `<p class="empty">Todavía no hay pedidos.</p>`}

 <details class="evento-cerrado" ${S.evOpen ? "open" : ""}><summary><h2 style="display:inline">Lanzamiento · 14 de diciembre (ya pasó)</h2></summary>
 <div class="kpis num">
  <div><b>${conf + confEsp}/${E.cupos + (E.cortesias || 0)}</b><span>Asistentes confirmados (total)</span></div>
  <div><b>${conf}/${E.cupos}</b><span>Cupos de venta ocupados</span></div>
  <div class="kpay"><b>${invitados.filter(pagado).length}/${E.cupos}</b><span>Pagados</span></div>
  <div><b>${confVenta}</b><span>Confirmados con compra</span></div>
  <div><b>${confLibre}</b><span>Confirmados sin compra</span></div>
  <div><b>${confEsp}/${E.cortesias || totEsp}</b><span>Confirmados de cortesía${E.cortesias ? ` · ${totEsp} invitados` : ""}</span></div>
  <div><b>${noVan}</b><span>No asistirán</span></div>
  <div><b>${sinr}</b><span>Invitados sin responder</span></div>
  <div><b>${porEnviar}</b><span>Mensajes por enviar</span></div>
 </div>
 <h2>Mapa de cupos</h2>
 ${mapa(all)}

 <h2>Invitados al lanzamiento</h2>
 <form class="addrow" id="nuevo" novalidate>
  <div class="f"><label for="n-n">Nombre del invitado</label><input id="n-n" name="nombre" autocomplete="off"></div>
  <div class="f"><label for="n-t">Celular</label><input id="n-t" name="celular" inputmode="tel" autocomplete="off"></div>
  <div class="f"><label for="n-k">Tipo</label><select id="n-k" name="tipo"><option value="compra">Con compra del libro</option><option value="especial">Especial, sin compra</option><option value="simbolica">Simbólica, con libro</option><option value="libre">Sin compra, ocupa cupo de venta</option></select></div>
  <button class="btn">Crear invitación</button>
 </form>
 <p class="err" id="n-err" hidden></p>
 ${l > 0 && esp.length ? `<p class="hint" style="margin-top:14px">Hay ${l === 1 ? "1 cupo libre" : l + " cupos libres"} y ${esp.length === 1 ? "1 persona" : esp.length + " personas"} en espera. Envíale el mensaje a ${esc(esp[0].nombre)}.</p>` : ""}
 ${all.length ? filtros(all) : ""}
 ${all.length ? `<div class="glist">${all.filter(FILTROS[S.filtro] ? FILTROS[S.filtro][1] : () => true).map(g => { const [lab, c] = g.estado === "sin-respuesta" && pasoLimite() ? ["No respondió", "no"] : LABEL[g.estado] || [g.estado, "no"]; const m = msg(g), w = m && wa(g.celular, m); return `<div class="gcard">
  <div class="ghead"><div><b>${esc(g.nombre)}</b>${isSim(g) ? ` <span class="chip list">Simbólica</span>` : esCort(g) ? ` <span class="chip list">Cortesía</span>` : g.tipo === "libre" ? ` <span class="chip list">Sin compra</span>` : ""}${g.flex && g.tipo === "compra" ? ` <span class="chip list">Dijo sí por WhatsApp</span>` : ""}<div class="small">${esc(g.celular)}${g.correo ? " · " + esc(g.correo) : ""}</div></div>
  <div style="text-align:right"><span class="chip ${c}">${lab}</span>${g.estado === "confirmado" && g.reconfirmado ? `<div class="small">Reconfirmó</div>` : ""}</div></div>
  <div class="small">${isReg(g) ? `Libro de cortesía · código ${codLibro(g)}` : g.tipo === "libre" && g.libro === "sinoferta" ? "Sin compra" : isApa(g) ? "Sin compra · puede apartar libro" : libroPagado(g) ? esc(g.libro) : isEsp(g) ? "Sin compra" : esc(g.libro || "Sin libro todavía")}</div>
  ${m ? `<label class="sent ${enviado(g) ? "on" : ""}"><input type="checkbox" data-sent="${esc(g.code)}" ${enviado(g) ? "checked" : ""}><span>${enviado(g) ? KLAB[KIND(g)] : "Marcar: " + KLAB[KIND(g)].toLowerCase()}</span></label>` : ""}
  <div class="gbtns">${g.estado === "confirmado" ? `<button class="btn wa" data-pase="${esc(g.code)}">Compartir pase</button>` : ""}${w ? `<a class="btn ${g.estado === "confirmado" ? "alt" : "wa"}" href="${w}" target="_blank" rel="noopener">Abrir WhatsApp</a>` : ""}${m ? `<button class="btn alt" data-copy="${esc(g.code)}">Copiar mensaje</button>` : ""}${g.estado === "sin-respuesta" && (g.enviados || {}).invitacion && !diaLimite() ? (wa(g.celular, recordar(g)) ? `<a class="btn alt" href="${wa(g.celular, recordar(g))}" target="_blank" rel="noopener">Recordar que confirme</a>` : `<button class="btn alt" data-copyr="${esc(g.code)}">Copiar recordatorio</button>`) : ""}<a class="btn alt" href="/i/${encodeURIComponent(g.code)}" target="_blank" rel="noopener">Ver invitación</a>${g.tipo === "compra" && g.estado === "sin-respuesta" ? `<button class="lnk" data-flex="${esc(g.code)}">${g.flex ? "Quitar: dijo sí por WhatsApp" : "Dijo sí por WhatsApp"}</button>` : ""}${!esCort(g) && g.estado !== "confirmado" && g.estado !== "no-asiste" && g.estado !== "cancelo" ? `<button class="lnk" data-marca="tiempo" data-code="${esc(g.code)}" data-on="${g.mas_tiempo ? 0 : 1}">${g.mas_tiempo ? "Quitar: pidió más tiempo" : "Pidió más tiempo"}</button>` : ""}${esCort(g) ? `<button class="lnk" data-marca="equipo" data-code="${esc(g.code)}" data-on="${g.equipo ? 0 : 1}">${g.equipo ? "Pasar a cortesía familia" : "Pasar a cortesía equipo"}</button><button class="lnk" data-marca="libro" data-code="${esc(g.code)}" data-on="${isReg(g) ? 0 : 1}">${isReg(g) ? "Quitar libro de cortesía" : "Darle libro con código"}</button>` : ""}${g.tipo === "libre" && !libroPagado(g) ? `<button class="lnk" data-pagolibro="${esc(g.code)}">${S.confirm === "pl-" + g.code ? "¿Confirmas que pagó $55.000?" : "Pagó su libro por fuera"}</button>` : ""}${g.tipo === "libre" ? `<button class="lnk" data-marca="cortesia" data-code="${esc(g.code)}" data-on="1">Pasar a cortesía familia</button><button class="lnk" data-marca="libro" data-code="${esc(g.code)}" data-on="${isReg(g) ? 0 : 1}">${isReg(g) ? "Quitar libro de cortesía" : "Darle libro con código"}</button>` : ""}${["compra", "simbolica"].includes(g.tipo) && ["sin-respuesta", "espera", "no-asiste", "cancelo"].includes(g.estado) && (g.libro || g.estado !== "cancelo") ? (g.libro ? `<button class="lnk" data-asistira="${esc(g.code)}">${S.confirm === "as-" + g.code ? "¿Confirmas que va al evento?" : "Ya pagó su libro: confirmar que va"}</button>` : `<button class="lnk" data-pagofuera="${esc(g.code)}">${S.confirm === "pf-" + g.code ? "¿Confirmas que pagó $55.000?" : "Pagó por fuera: confirmar"}</button>`) : ""}${g.estado === "sin-respuesta" || g.estado === "espera" ? `<button class="lnk" data-noasiste="${esc(g.code)}" data-on="1">${S.confirm === "no-" + g.code ? "¿Confirmas? No asistirá" : "Dijo que no"}</button>` : ""}${g.estado === "no-asiste" ? `<button class="lnk" data-noasiste="${esc(g.code)}" data-on="0">Deshacer: no asistirá</button>` : ""}${g.estado === "confirmado" ? `<button class="lnk" data-free="${esc(g.code)}">${S.confirm === g.code ? "¿Confirmas? Liberar" : "Liberar cupo"}</button>` : ""}</div>
 </div>`; }).join("")}</div>` : `<p class="empty">Crea tu primera invitación con el nombre y el celular de la persona.</p>`}

 <h2>Recordatorios</h2>
 <ol class="steps">
  <li><b>Al crear la invitación</b><span>Envíale su enlace personal con el botón Abrir WhatsApp.</span></li>
  <li><b>${E.limite[0].toUpperCase() + E.limite.slice(1)}</b><span>Último día para confirmar. Ese día, Abrir WhatsApp trae un recordatorio para quien no ha respondido. Desde el día siguiente aparecen como "No respondió".</span></li>
  <li><b>${E.reconfirmar[0].toUpperCase() + E.reconfirmar.slice(1)}</b><span>Recordatorio por WhatsApp con fecha, hora, lugar, código de vestimenta y una frase del poemario. Usa Abrir WhatsApp en cada confirmado.</span></li>
 </ol>

 <h2>Quieren que les avises</h2>
 ${avisos.length ? `<div class="tw"><table><thead><tr><th>Nombre</th><th>WhatsApp</th><th>Desde</th></tr></thead><tbody>${avisos.map(a => `<tr><td>${esc(a.nombre)}</td><td>${esc(a.celular)}</td><td class="num">${fecha(a.fecha)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="empty">Aquí aparecen las personas que dejen sus datos en "Déjame tus datos".</p>`}
 </details>
 </div>`;
}

// ---------- gracias ----------
function gracias() {
  const g = S.gracias;
  if (!g) return `<div class="invite light"><div class="w"><div class="card"><img class="orn" src="/img/limon.png" alt=""><h1>Verificando tu pago…</h1><p class="exp">Esto toma unos segundos.</p></div></div></div>`;
  const back = g.invitado ? `/i/${encodeURIComponent(g.invitado)}` : "/";
  let h;
  if (g.pago === "aprobado") h = `<span class="eyebrow">Pago recibido</span><h1>Gracias, ${esc((g.nombre || "").split(" ")[0])}</h1>
    <p class="exp">${g.tipo === "evento" ? (g.cupo ? `Gracias por acompañarme en este momento tan significativo para mí. Tu asistencia al lanzamiento quedó confirmada y tu ejemplar te espera esa noche.` : "Recibimos tu pago. Te escribiremos para confirmar tu lugar.") : g.tipo === "apartar" ? "Tu ejemplar quedó apartado y te espera la noche del lanzamiento." : g.tipo === "recoger" ? "Tu ejemplar quedó apartado. Te escribimos para coordinar la entrega en Barranquilla." : `Tu pedido ${esc(g.id)} quedó registrado por ${cop(g.total)}. Te escribiremos cuando salga tu envío.`}</p>`;
  else if (g.pago === "pendiente") h = `<span class="eyebrow">Pago en proceso</span><h1>Tu pago se está procesando</h1><p class="exp">Algunos pagos por PSE tardan unos minutos. Esta página se actualiza sola.</p>`;
  else h = `<span class="eyebrow">Pago no completado</span><h1>No se pudo completar el pago</h1><p class="exp">No se hizo ningún cobro. Puedes intentarlo de nuevo con otro medio de pago.</p>`;
  return `<div class="invite light"><div class="w"><div class="card"><img class="orn" src="/img/limon.png" alt="">${h}<a class="btn" style="margin-top:18px" href="${back}">${g.invitado ? ((g.tipo === "evento" && g.cupo) || g.tipo === "apartar" ? "Ver mi pase de entrada" : "Volver a mi invitación") : "Volver a la tienda"}</a></div></div></div>`;
}
async function cargarGracias(intento = 0) {
  const id = new URLSearchParams(location.search).get("bold-order-id");
  if (!id) { S.gracias = { pago: "rechazado" }; render(); return; }
  try { S.gracias = await api("/api/estado?orden=" + encodeURIComponent(id)); } catch (e) { S.gracias = { pago: "pendiente" }; }
  if (S.gracias.pago === "aprobado" && S.gracias.tipo === "tienda") { S.cart = {}; saveCart(); }
  render();
  if (S.gracias.pago === "pendiente" && intento < 20) setTimeout(() => cargarGracias(intento + 1), 6000);
}

// ---------- hojas laterales ----------
const LEGAL = {
  datos: ["Política de tratamiento de datos", () => `
  <p><b>Responsable:</b> ${esc(CONFIG.autor)}, Barranquilla, Colombia.${CONFIG.contacto ? " Contacto: " + esc(CONFIG.contacto) + "." : ""}</p>
  <p>Esta política sigue la Ley 1581 de 2012 y el Decreto 1377 de 2013.</p>
  <h3>Qué datos recogemos</h3><p>Nombre, correo, celular, dirección de envío y los datos de tu compra o de tu invitación. Los pagos los procesa Bold: aquí no se guardan datos de tarjetas ni de cuentas bancarias.</p>
  <h3>Para qué los usamos</h3><p>Para procesar y enviar tus pedidos, gestionar las invitaciones y los cupos del lanzamiento, y enviarte confirmaciones y recordatorios. Solo si lo autorizas, para avisarte de lanzamientos y novedades.</p>
  <h3>Con quién los compartimos</h3><p>Solo con la transportadora y la pasarela de pagos, en lo necesario para cumplir tu pedido.</p>
  <h3>Tus derechos</h3><p>Puedes conocer, actualizar, rectificar y suprimir tus datos, revocar tu autorización, pedir prueba de ella y presentar quejas ante la Superintendencia de Industria y Comercio. Las consultas se responden en máximo 10 días hábiles y los reclamos en máximo 15 días hábiles.</p>
  <h3>Vigencia</h3><p>Rige desde su publicación. Tus datos se conservan mientras sean necesarios para estas finalidades.</p>`],
  terminos: ["Términos de compra", () => `
  <p>Los precios están en pesos colombianos e incluyen todo menos el envío, que se suma al pagar.</p>
  <h3>Envío del libro</h3><p>${esc(P.preventa.nombre)} ya está a la venta. Tu ejemplar se envía después de confirmar tu pago, en los tiempos indicados para tu ciudad.</p>
  <h3>Pagos</h3><p>Se procesan con Bold: Nequi, PSE, Botón Bancolombia, QR Bre-B y tarjetas.</p>`],
  envios: ["Política de envíos", () => `
  <h3>Tarifas y tiempos</h3><p>Barranquilla: ${cop(CONFIG.envios.bq.precio)}, ${CONFIG.envios.bq.tiempo}. Resto de Colombia: ${cop(CONFIG.envios.co.precio)}, ${CONFIG.envios.co.tiempo}. Envío gratis desde ${cop(CONFIG.envioGratisDesde)}.</p>
  <h3>Si tu libro llega dañado</h3><p>Escríbenos en los 5 días siguientes a la entrega con fotos del libro y del empaque, y te enviamos uno nuevo sin costo.</p>`]
};
const count = () => Object.values(S.cart).reduce((a, b) => a + b, 0);
const subtotal = () => Object.entries(S.cart).reduce((a, [k, q]) => a + (P[k] ? precio(k, COD) * q : 0), 0);
function sheet() {
  const o = $("#overlay");
  if (!S.sheet) { o.innerHTML = ""; document.body.style.overflow = ""; return; }
  document.body.style.overflow = "hidden";
  const head = t => `<div class="sheethead"><h2>${t}</h2><button class="x" data-close aria-label="Cerrar">✕</button></div>`;
  let h = "";
  if (S.sheet === "cart") {
    const sub = subtotal(), falta = enPersonaCod(COD) ? 0 : CONFIG.envioGratisDesde - sub;
    h = head("Tu carrito") + (count() ? `
   <div>${Object.entries(S.cart).filter(([k]) => P[k]).map(([k, q]) => `<div class="line"><div><b>${esc(P[k].nombre)}</b><div class="small">${P[k].tipo}${k === "preventa" && precio(k, COD) < P.preventa.despues ? ` · <s>${cop(P.preventa.despues)}</s>` : k === "libro1" && COD ? ` · <s>${cop(precio(k, ""))}</s>` : ""}</div>
    <div class="qty"><button data-dec="${k}" aria-label="Quitar uno">−</button><span class="num">${q}</span><button data-add="${k}" aria-label="Agregar uno">+</button></div></div><div class="num">${cop(precio(k, COD) * q)}</div></div>`).join("")}</div>
   ${enPersonaCod(COD) ? `<p class="hint">Te lo entrego en persona: no pagas envío</p>` : falta > 0 ? `<p class="hint num">Te faltan ${cop(falta)} para el envío gratis</p>` : `<p class="hint">Tu envío es gratis</p>`}
   <form id="cupon" class="cupon" novalidate><label for="c-cod">Código de descuento</label><div class="cuprow"><input id="c-cod" name="codigo" autocomplete="off" autocapitalize="characters" value="${esc(COD)}" placeholder="Escribe tu código"><button class="btn alt" type="submit">Aplicar</button></div>${COD ? `<p class="hint">Descuento especial ${esc(COD)} aplicado ✓ <button type="button" class="lnk" data-quitarcod>Quitar</button></p>` : ""}<p class="err" id="cod-err" hidden></p></form>
   <div class="totals"><div class="t"><span>Subtotal</span><span class="num">${cop(sub)}</span></div></div>
   <button class="btn" data-step="datos">Continuar</button>` : `<p>Tu carrito está vacío.</p><button class="btn" data-close>Volver a la tienda</button>`);
  }
  if (S.sheet === "datos") {
    const d = S.draft || {};
    const per = enPersonaCod(COD);
    h = head(per ? "Tus datos" : "Datos de envío") + `<form id="datos" class="done" novalidate>
   <div class="f"><label for="c-n">Nombre completo</label><input id="c-n" name="nombre" autocomplete="name" value="${esc(d.nombre)}"></div>
   <div class="row2"><div class="f"><label for="c-e">Correo</label><input id="c-e" name="correo" type="email" autocomplete="email" value="${esc(d.correo)}"></div>
   <div class="f"><label for="c-t">Celular</label><input id="c-t" name="celular" inputmode="tel" autocomplete="tel" value="${esc(d.celular)}"></div></div>
   ${per ? `<p class="hint">Tu ejemplar te lo entrego en persona, así que no necesito tu dirección.</p>` : `<div class="f"><label for="c-z">Destino</label><select id="c-z" name="zona">${Object.entries(CONFIG.envios).map(([k, v]) => `<option value="${k}" ${d.zona === k ? "selected" : ""}>${v.label}</option>`).join("")}</select></div>
   <div class="f"><label for="c-c">Barrio y ciudad</label><input id="c-c" name="ciudad" value="${esc(d.ciudad)}"></div>
   <div class="f"><label for="c-d">Dirección</label><input id="c-d" name="direccion" autocomplete="street-address" value="${esc(d.direccion)}"></div>`}
   <label class="chk"><input type="checkbox" id="c-g" name="regalo" value="si" ${d.regalo ? "checked" : ""}><span>Es para regalo</span></label>
   <div id="regalo-box" class="done" ${d.regalo ? "" : "hidden"}><div class="f"><label for="c-p">¿Para quién es?</label><input id="c-p" name="para" value="${esc(d.para)}"></div>
   <div class="f"><label for="c-m">Mensaje para la tarjeta</label><textarea id="c-m" name="tarjeta" rows="2">${esc(d.tarjeta)}</textarea></div></div>
   <div class="f"><label for="c-x">Dedicatoria (opcional)</label><textarea id="c-x" name="dedicatoria" rows="2">${esc(d.dedicatoria)}</textarea></div>
   ${CHK}<p class="err" id="c-err" hidden></p>
   <button class="btn">Ir a pagar</button>
   <p class="note">Puedes pagar por transferencia con la llave Bre-B o con tarjeta, PSE u otros medios.</p></form>`;
  }
  if (S.sheet === "legal") {
    const [t, f] = LEGAL[S.legal];
    h = head(t) + `<div class="legal">${f()}</div><button class="btn" ${S.back ? "data-back" : "data-close"}>${S.back ? "Volver" : "Cerrar"}</button>`;
  }
  if (S.sheet === "pago") h = head("¿Cómo quieres pagar?") + `<div class="pagos">
   <button class="btn" data-medio="nequi">Transferencia con llave Bre-B</button>
   <button class="btn alt" data-medio="bold">Tarjeta, PSE u otros medios</button></div>
   <p class="note">Con la transferencia por Bre-B tu pago se confirma cuando yo lo verifique.</p>`;
  if (S.sheet === "nequi") { const r = S.nequi || {}, num = CONFIG.breb;
    const txt = `Hola, Ana María ✨ Te envío el comprobante de mi transferencia por ${cop(r.amount)} (pedido ${r.orderId}).`;
    h = head("Transfiere por Bre-B") + `<div class="nequi"><span class="eyebrow">Valor a transferir</span><b class="num big">${cop(r.amount)}</b>
   <span class="eyebrow">Llave Bre-B</span><b class="num big">${num}</b><span class="small">${esc(CONFIG.brebNombre)}</span>
   <button class="btn alt" data-copynum>Copiar llave</button></div>
   <ol class="steps"><li><b>Haz la transferencia</b><span>Desde la app de cualquier banco o Nequi, con la llave Bre-B y por el valor exacto.</span></li>
   <li><b>Envíame el comprobante</b><span>Por WhatsApp, con el botón de abajo.</span></li>
   <li><b>Listo</b><span>${r.tipo === "evento" ? "Cuando verifique tu pago, tu cupo queda confirmado y en tu invitación aparece tu pase con el código QR." : r.tipo === "tienda" ? (enPersonaCod(COD) ? "Cuando verifique tu pago, separo tu ejemplar y te escribo para coordinar la entrega." : "Cuando verifique tu pago, preparo tu pedido y te escribo para el envío.") : "Cuando verifique tu pago, tu ejemplar queda apartado a tu nombre."}</span></li></ol>
   <a class="btn wa" href="${wa(CONFIG.waPagos, txt)}" target="_blank" rel="noopener">Enviar comprobante por WhatsApp</a>
   <button class="btn alt" data-close>Cerrar</button>`; }
  if (S.sheet === "msg") h = head("Mensaje para WhatsApp") + `<p>Copia este texto y pégalo en el chat de la persona.</p><textarea class="msg" id="msgtxt" readonly>${esc(S.msg)}</textarea><button class="btn" data-close>Listo</button>`;
  o.innerHTML = `<div class="shade" data-shade><aside class="sheet" role="dialog" aria-modal="true">${h}</aside></div>`;
  const m = $("#msgtxt"); if (m) { m.focus(); m.select(); }
}

// ---------- render ----------
function render() {
  const r = route();
  const keep = {}; ["rsvp", "nuevo", "nolibro", "aviso", "apartar"].forEach(id => { if ($("#" + id)) keep[id] = new FormData($("#" + id)); });
  $("#app").innerHTML = r === "panel" ? panel() : r === "inv" ? invitacion() : r === "gracias" ? gracias() : tienda();
  for (const id in keep) { const f = $("#" + id); if (!f) continue; for (const [k, v] of keep[id]) { const el = f.elements[k]; if (!el) continue; if (el.type === "checkbox") el.checked = true; else if (el.length && el[0] && el[0].type === "radio") [...el].forEach(x => x.checked = x.value === v); else el.value = v; } }
}
async function cargarInvitacion() {
  try { const d = await api("/api/invitacion?code=" + encodeURIComponent(code())); S.guest = d.invitado; S.info = d; }
  catch (e) { S.guest = null; S.info = false; }
  render();
}
async function accionInv(action, datos, btn) {
  if (btn) btn.disabled = true;
  try { const d = await api("/api/invitacion", { code: code(), action, datos }); S.guest = d.invitado; S.info = d; S.flow = null; S.confirm = null; render(); return true; }
  catch (e) { toast(e.message); if (btn) btn.disabled = false; return false; }
}
async function cargarPanel() {
  if (!S.pass) { render(); return; }
  try { S.admin = await adminApi(); }
  catch (e) { S.admin = null; if (e.status === 401) { S.pass = ""; try { sessionStorage.removeItem("panel"); } catch (x) {} } else toast(e.message); }
  render();
}
function valid(data, req) {
  for (const k of req) if (!String(data[k] || "").trim()) return "Completa todos los campos para continuar.";
  if (req.includes("correo") && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.correo)) return "Revisa el correo: falta algo en la dirección.";
  if (!data.acepto) return "Acepta la política de tratamiento de datos para continuar.";
  return "";
}
const showErr = (id, m) => { const x = $(id); x.textContent = m; x.hidden = false; };

document.addEventListener("toggle", e => { if (e.target.classList && e.target.classList.contains("evento-cerrado")) S.evOpen = e.target.open; }, true);

document.addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target, data = Object.fromEntries(new FormData(f)), btn = f.querySelector("button:not([type=button])");
  if (f.dataset.dircode) {
    try { S.admin = await adminApi({ action: "direccion", code: f.dataset.dircode, direccion: data.direccion }); render(); toast("Dirección guardada"); } catch (err) { toast(err.message); }
    return;
  }
  if (f.id === "cupon") {
    const v = String(data.codigo || "").trim();
    if (!codigoValido(v)) return showErr("#cod-err", "Ese código no es válido.");
    setCod(v); sheet(); render(); toast("Código " + COD + " aplicado"); return;
  }
  if (f.id === "datos") {
    const m = valid(data, enPersonaCod(COD) ? ["nombre", "correo", "celular"] : ["nombre", "correo", "celular", "ciudad", "direccion"]); if (m) return showErr("#c-err", m);
    S.draft = data;
    await pagar({ tipo: "tienda", items: S.cart, datos: { ...data, codigo: COD } }, btn);
  }
  if (f.id === "rsvp") {
    const m = valid(data, ["correo", "celular"]); if (m) return showErr("#r-err", m);
    if (isApa(S.guest) && (data.extra === "preventa" || data.extra === "combo")) {
      if (!(await accionInv("confirmar", data, btn))) return;
      await pagar({ tipo: "apartar", code: code(), k: data.extra, datos: data }, btn); return;
    }
    if (isEsp(S.guest)) { if (await accionInv("confirmar", data, btn)) $(".form.done")?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    await pagar({ tipo: "evento", code: code(), k: data.extra, datos: data }, btn);
  }
  if (f.id === "apartar") {
    const m = valid(data, ["correo", "celular"]); if (m) return showErr("#y-err", m);
    await pagar({ tipo: "apartar", code: code(), k: data.extra === "combo" ? "combo" : "preventa", datos: data }, btn);
    return;
  }
  if (f.id === "nolibro") {
    const m = valid(data, ["correo", "celular"]); if (m) return showErr("#x-err", m);
    const k = data.extra === "combo" ? "combo" : "preventa";
    if (data.entrega === "domicilio") { S.cart = { [k]: 1 }; saveCart(); S.draft = { ...(S.draft || {}), nombre: S.guest.nombre, correo: data.correo, celular: data.celular }; S.sheet = "datos"; sheet(); return; }
    await pagar({ tipo: "recoger", code: code(), k, datos: data }, btn);
  }
  if (f.id === "aviso") {
    if (!String(data.nombre || "").trim() || !String(data.celular || "").trim()) return showErr("#a-err", "Escribe tu nombre y tu WhatsApp.");
    if (!data.acepto) return showErr("#a-err", "Acepta la política de tratamiento de datos para continuar.");
    btn.disabled = true;
    try { await api("/api/aviso", data); S.avisado = true; render(); toast("Listo, te aviso"); } catch (err) { btn.disabled = false; showErr("#a-err", err.message); }
  }
  if (f.id === "login") {
    S.pass = data.pass || "";
    try { S.admin = await adminApi(); try { sessionStorage.setItem("panel", S.pass); } catch (x) {} render(); }
    catch (err) { showErr("#p-err", err.status === 401 ? "Contraseña incorrecta." : err.message); }
  }
  if (f.id === "nuevo") {
    if (!String(data.nombre || "").trim() || !String(data.celular || "").trim()) return showErr("#n-err", "Escribe el nombre y el celular para crear la invitación.");
    btn.disabled = true;
    try { S.admin = await adminApi({ action: "crear", ...data }); f.reset(); render(); toast("Invitación creada para " + data.nombre.trim().split(" ")[0]); }
    catch (err) { btn.disabled = false; showErr("#n-err", err.message); }
  }
});

document.addEventListener("click", async e => {
  const t = e.target.closest("[data-probaraviso],[data-add],[data-dec],[data-open-cart],[data-close],[data-step],[data-free],[data-flex],[data-medio],[data-copynum],[data-ver],[data-noasiste],[data-marca],[data-copy],[data-copyr],[data-rsvp],[data-shade],[data-legal],[data-back],[data-reload],[data-logout],[data-filtro],[data-pagofuera],[data-asistira],[data-pagolibro],[data-anular],[data-pase],[data-quitarcod],[data-entregado]");
  if (!t) return;
  if (t.matches("[data-shade]")) { if (e.target === t) { S.sheet = null; sheet(); } return; }
  if (t.dataset.add) { S.cart[t.dataset.add] = (S.cart[t.dataset.add] || 0) + 1; saveCart(); S.sheet = "cart"; sheet(); render(); }
  else if (t.dataset.dec) { const k = t.dataset.dec; S.cart[k]--; if (S.cart[k] <= 0) delete S.cart[k]; saveCart(); sheet(); render(); }
  else if (t.hasAttribute("data-open-cart")) { S.sheet = "cart"; sheet(); }
  else if (t.hasAttribute("data-close")) { S.sheet = null; sheet(); }
  else if (t.dataset.step) { S.sheet = t.dataset.step; sheet(); }
  else if (t.dataset.legal) { const fm = t.closest("form"); if (fm && fm.id === "datos") S.draft = Object.fromEntries(new FormData(fm)); S.back = S.sheet && S.sheet !== "legal" ? S.sheet : S.back; S.legal = t.dataset.legal; S.sheet = "legal"; sheet(); }
  else if (t.hasAttribute("data-back")) { S.sheet = S.back || null; S.back = null; sheet(); }
  else if (t.dataset.rsvp) {
    const a = t.dataset.rsvp;
    if (a === "si" || a === "si-libro") { S.flow = "si"; S.conLibro = a === "si-libro"; render(); }
    else if (a === "apartar") { S.flow = "apartar"; render(); $("#apartar")?.scrollIntoView({ behavior: "smooth", block: "start" }); }
    else if (a === "volver") { S.flow = null; render(); }
    else if (a === "pre-cancelar") { S.confirm = "cancelar"; render(); }
    else await accionInv(a, null, t);
  }
  else if (t.hasAttribute("data-filtro")) { S.filtro = t.dataset.filtro; render(); }
  else if (t.hasAttribute("data-reload")) cargarPanel();
  else if (t.hasAttribute("data-probaraviso")) { try { await adminApi({ action: "probaraviso" }); toast("Aviso de prueba enviado a tu correo"); } catch (err) { toast(err.message); } }
  else if (t.hasAttribute("data-logout")) { S.pass = ""; S.admin = null; try { sessionStorage.removeItem("panel"); } catch (x) {} render(); }
  else if (t.dataset.copy || t.dataset.copyr) {
    const g = S.admin.invitados.find(x => x.code === (t.dataset.copy || t.dataset.copyr)); if (!g) return; const text = t.dataset.copyr ? recordar(g) : msg(g);
    const fallback = () => { S.msg = text; S.sheet = "msg"; sheet(); };
    try { navigator.clipboard.writeText(text).then(() => toast("Mensaje copiado. Pégalo en WhatsApp"), fallback); } catch (err) { fallback(); }
  }
  else if (t.dataset.medio) {
    const p = S.pay; if (!p) return; S.sheet = null; sheet();
    await pagar({ ...p, medio: t.dataset.medio }, t);
  }
  else if (t.hasAttribute("data-copynum")) { try { navigator.clipboard.writeText(CONFIG.breb).then(() => toast("Llave copiada")); } catch (x) {} }
  else if (t.dataset.ver) {
    const ok = t.dataset.ok === "1";
    if (!ok && S.confirm !== "nover-" + t.dataset.ver) { S.confirm = "nover-" + t.dataset.ver; render(); return; }
    S.confirm = null;
    try { S.admin = await adminApi({ action: "verificar", id: t.dataset.ver, ok }); render(); toast(ok ? "Pago confirmado" : "Marcado: no llegó"); } catch (err) { toast(err.message); }
  }
  else if (t.dataset.marca) {
    try { S.admin = await adminApi({ action: "marca", campo: t.dataset.marca, code: t.dataset.code, on: t.dataset.on === "1" }); render(); toast("Listo"); } catch (err) { toast(err.message); }
  }
  else if (t.dataset.noasiste) {
    const c = t.dataset.noasiste, on = t.dataset.on === "1";
    if (on && S.confirm !== "no-" + c) { S.confirm = "no-" + c; render(); return; }
    S.confirm = null;
    try { S.admin = await adminApi({ action: "noasiste", code: c, on }); render(); toast(on ? "Marcada: no asistirá" : "Listo, vuelve a sin responder"); } catch (err) { toast(err.message); }
  }
  else if (t.dataset.flex) {
    const g = S.admin.invitados.find(x => x.code === t.dataset.flex); if (!g) return;
    try { S.admin = await adminApi({ action: "flex", code: g.code, on: !g.flex }); render(); toast(g.flex ? "Listo" : "Marcada: dijo sí por WhatsApp"); } catch (err) { toast(err.message); }
  }
  else if (t.dataset.entregado) {
    try { S.admin = await adminApi({ action: "entregado", code: t.dataset.entregado, on: t.dataset.on === "1" }); render(); toast(t.dataset.on === "1" ? "Marcado como entregado" : "Vuelve a por entregar"); } catch (err) { toast(err.message); }
  }
  else if (t.hasAttribute("data-quitarcod")) { setCod(""); sheet(); render(); }
  else if (t.dataset.pase) {
    const g = (S.admin?.invitados || []).find(x => x.code === t.dataset.pase); if (!g) return;
    try { const r = await compartirPase(g); if (r === "copy") toast("Pase copiado: pégalo en el chat de WhatsApp que se abrió"); } catch (err) { toast("No se pudo crear el pase"); }
  }
  else if (t.dataset.anular) {
    const c = t.dataset.anular;
    if (S.confirm !== "an-" + c) { S.confirm = "an-" + c; render(); return; }
    S.confirm = null;
    try { S.admin = await adminApi({ action: "anular", id: c }); render(); toast("Pago anulado"); } catch (err) { toast(err.message); }
  }
  else if (t.dataset.pagolibro) {
    const c = t.dataset.pagolibro;
    if (S.confirm !== "pl-" + c) { S.confirm = "pl-" + c; render(); return; }
    S.confirm = null;
    try { S.admin = await adminApi({ action: "pagolibro", code: c }); render(); toast("Libro pagado registrado"); } catch (err) { toast(err.message); }
  }
  else if (t.dataset.asistira) {
    const c = t.dataset.asistira;
    if (S.confirm !== "as-" + c) { S.confirm = "as-" + c; render(); return; }
    S.confirm = null;
    try { S.admin = await adminApi({ action: "asistira", code: c }); render(); toast("Confirmada, con su cupo"); } catch (err) { toast(err.message); }
  }
  else if (t.dataset.pagofuera) {
    const c = t.dataset.pagofuera;
    if (S.confirm !== "pf-" + c) { S.confirm = "pf-" + c; render(); return; }
    S.confirm = null;
    try { S.admin = await adminApi({ action: "pagofuera", code: c }); render(); toast("Confirmado con su libro"); } catch (err) { toast(err.message); }
  }
  else if (t.dataset.free) {
    const c = t.dataset.free;
    if (S.confirm !== c) { S.confirm = c; render(); return; }
    S.confirm = null;
    try { S.admin = await adminApi({ action: "liberar", code: c }); render(); toast("Cupo liberado"); } catch (err) { toast(err.message); }
  }
});
document.addEventListener("change", async e => {
  if (e.target.dataset && e.target.dataset.sent) {
    const g = S.admin.invitados.find(x => x.code === e.target.dataset.sent); if (!g) return;
    const k = KIND(g), on = e.target.checked;
    g.enviados = { ...(g.enviados || {}), [k]: on ? new Date().toISOString() : null }; render();
    try { await adminApi({ action: "enviado", code: g.code, kind: k, on }); } catch (err) { toast(err.message); cargarPanel(); }
    return;
  }
  if (e.target.id === "c-g") { const b = $("#regalo-box"); if (b) b.hidden = !e.target.checked; return; }
  const id = e.target.dataset?.estado; if (!id) return;
  try { S.admin = await adminApi({ action: "estado", id, estado: e.target.value }); toast("Estado actualizado"); } catch (err) { toast(err.message); }
});

// ---------- inicio ----------
render();
const r0 = route();
if (r0 === "inv") cargarInvitacion();
if (r0 === "panel") cargarPanel();
if (r0 === "gracias") cargarGracias();
if (r0 === "tienda" && location.hash) setTimeout(() => { const el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }, 50);

document.addEventListener("change", e => {
  const t = e.target;
  if (t.name === "extra" && t.closest("#rsvp") && isApa(S.guest)) { S.conLibro = t.value !== "solo"; const b = $("#r-go"); if (b) b.textContent = S.conLibro ? "Confirmar y reservar mi libro" : "Confirmar mi asistencia"; }
});
