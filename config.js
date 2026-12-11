// ===== TODO LO EDITABLE DEL SITIO ESTÁ AQUÍ =====
// Precios, envíos y datos del evento. El servidor también usa este archivo para cobrar,
// así que el precio que se ve es siempre el que se cobra.
export const CONFIG = {
  autor: "Ana María Drago De La Hoz",
  firma: "Ana María",       // cómo firmas los mensajes de WhatsApp
  contacto: "",            // correo de contacto para la política de datos
  instagramContacto: "festiviashop",
  nequi: "3014041531",      // pago por transferencia, sin comisión (se verifica en el panel)
  podcast: "https://open.spotify.com/episode/5l7wa6NWHOXekR0EUPDo21",
  playlist: "6rLbqgGC64TgxErqKF9Xbs",
  portadaReel: "https://www.instagram.com/reel/DgtN8jURCyh/", // revelación de la portada (va en el recordatorio del 8 dic) // Spotify: De: Anónimo, Para: Hipotético
  envioGratisDesde: 150000,
  envios: {
    bq: { label: "Barranquilla", precio: 8000, tiempo: "1 a 2 días hábiles" },
    co: { label: "Otra ciudad de Colombia", precio: 15000, tiempo: "3 a 5 días hábiles" }
  },
  evento: {
    fechaISO: "2026-12-14T18:30:00-05:00", finISO: "2026-12-14T20:30:00-05:00",
    fecha: "Lunes 14 de diciembre", hora: "6:30 p. m.",
    lugar: "Biblioteca Piloto del Caribe, Plaza de la Aduana",
    direccion: "Vía 40 # 36-135, Edificio de la Aduana, Barranquilla",
    cupos: 40,          // cupos reales de venta (los controla el panel)
    cuposVisibles: 30,  // lo que ven los invitados en la invitación
    cortesias: 10,      // cupos de cortesía
    vestimenta: "plateado, crema y negro",
    limite: "martes 8 de diciembre", limiteISO: "2026-12-08", reconfirmar: "sábado 12 de diciembre", vispera: "domingo 13 de diciembre"
  },
  productos: {
    libro1: { nombre: "Sinergia dicotómica", sub: "Antología de sentimientos", tipo: "Primer libro", precio: 35000 },
    preventa: { nombre: "De: Anónimo, Para: Hipotético", tipo: "Preventa · segundo libro", precio: 55000, despues: 60000 },
    combo: { nombre: "Sinergia dicotómica + De: Anónimo, Para: Hipotético", tipo: "Combo", precio: 75000 }
  }
};
