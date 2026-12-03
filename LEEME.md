# Sitio de libros y lanzamiento: guía para ponerlo al aire

## Qué hay en esta carpeta
- `index.html`, `app.js`, `style.css`, `img/`: el sitio (tienda, invitaciones, panel).
- `config.js`: **precios, envíos y datos del evento**. Es el único archivo que tendrás que editar.
- `api/`: la parte privada que habla con Bold y con la base de datos.
- `supabase.sql`: crea las tablas en Supabase.

Direcciones del sitio una vez publicado:
- Tienda: `https://tu-dominio/`
- Invitación de cada persona: `https://tu-dominio/i/codigo` (se crean en el panel)
- Tu panel: `https://tu-dominio/panel` (con contraseña)

---

## Paso 2. Base de datos (Supabase)
1. Entra a tu proyecto `libros-ana` en supabase.com.
2. Menú izquierdo → **SQL Editor** → **New query**.
3. Abre `supabase.sql`, copia todo, pégalo y oprime **Run**. Debe decir *Success*.
4. Menú izquierdo → **Project Settings** → **API Keys** (o **API**). Copia en una nota privada:
   - **Project URL** (empieza por `https://` y termina en `.supabase.co`).
   - La llave **secret** (o **service_role**). Es secreta: no la compartas con nadie.

## Paso 3. Subir el código (GitHub)
1. En github.com → botón **New** (repositorio nuevo). Nombre: `libros-ana`. Márcalo **Private**. **Create repository**.
2. En la página que aparece, toca **uploading an existing file**.
3. Arrastra **todo el contenido** de esta carpeta (incluidas las carpetas `api` e `img`). **Commit changes**.

## Paso 4. Publicar (Vercel)
1. En vercel.com → **Add New… → Project** → elige `libros-ana` → **Import**.
2. *Framework Preset*: **Other**. No cambies nada más.
3. Abre **Environment Variables** y agrega una por una (nombre exacto a la izquierda, valor a la derecha):

| Nombre | Valor |
|---|---|
| `SUPABASE_URL` | El Project URL de Supabase |
| `SUPABASE_SERVICE_KEY` | La llave secret / service_role de Supabase |
| `BOLD_API_KEY` | Llave **de identidad** de Bold (**de pruebas** por ahora) |
| `BOLD_SECRET_KEY` | Llave **secreta** de Bold (**de pruebas** por ahora) |
| `BOLD_ENV` | `pruebas` |
| `ADMIN_PASSWORD` | Una contraseña que inventes para tu panel |
| `SITE_URL` | Por ahora déjalo vacío; lo llenas en el paso 6 |

4. **Deploy**. Al terminar, Vercel te da una dirección tipo `libros-ana.vercel.app`.

## Paso 5. Probar en modo pruebas (sin dinero real)
1. Abre la dirección, agrega un libro y paga. En Bold usa la tarjeta de prueba **4111 1111 1111 1111** (aprobada) o, en PSE, el banco que dice *aprobada*. Para probar un rechazo: **4970 1100 0000 0062**.
2. Debes volver a la página de "gracias" con el pago recibido.
3. Entra a `/panel` con tu contraseña: ahí debe aparecer el pedido.
4. Crea una invitación de prueba en el panel, ábrela con **Ver invitación** y confírmala.
5. **Webhook** (para que Bold confirme pagos aunque la persona cierre la página): en el panel de Bold → **Integraciones → Webhooks → Configurar webhook** → URL: `https://TU-DIRECCION/api/webhook` → **Crear webhook**. En pruebas, Bold solo lo envía con el botón **"Probar el webhook"** después de una compra de prueba.

## Paso 6. Tu dominio
1. Vercel → tu proyecto → **Settings → Domains** → escribe tu dominio → **Add**.
2. Vercel te muestra uno o dos registros DNS. Cópialos en la configuración DNS de donde compraste el dominio (si lo compraste en Vercel, se hace solo). Puede tardar desde minutos hasta unas horas.
3. Vercel → **Settings → Environment Variables** → `SITE_URL` = `https://tu-dominio` (sin barra al final).
4. **Deployments** → los tres puntos del último → **Redeploy**.
5. Actualiza la URL del webhook en Bold con tu dominio.

## Paso 7. Cobrar de verdad
1. Vercel → **Environment Variables**: cambia `BOLD_API_KEY` y `BOLD_SECRET_KEY` por las llaves **de producción**, y `BOLD_ENV` por `produccion`.
2. **Redeploy**.
3. Haz una compra real pequeña tú misma para confirmar que todo llega (luego puedes anularla desde Bold).

## Paso 8. Enviar las invitaciones
En `/panel` → crea cada invitado (con compra o especial) → **Abrir WhatsApp** → enviar.
El **sábado 12 de diciembre** usa otra vez **Abrir WhatsApp** en cada confirmado: el mensaje de recordatorio ya va escrito.

---

## Cambiar precios, fechas o textos del evento
En GitHub abre `config.js` → ícono del lápiz → cambia el valor → **Commit changes**. Vercel publica el cambio solo en un minuto.

## Si algo falla
- Vercel → tu proyecto → **Logs**: ahí aparecen los errores del servidor.
- Un pago que aparece "Pago sin completar" en el panel es alguien que abrió Bold y no terminó. Desaparece solo a los 2 días.
- Si un pedido dice "Pagó pero ya no había cupos: contactar", escríbele a esa persona: pagó justo cuando se llenó el último puesto.
