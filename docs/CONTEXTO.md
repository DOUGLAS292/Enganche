# Enganche — contexto durable

> Memoria escrita del proyecto. Claude no recuerda conversaciones anteriores:
> todo lo que una sesión nueva necesita saber debe estar aquí, en
> `docs/OPERACION.md` o en la memoria privada del proyecto. **Este repo es
> público**: aquí no van secretos, datos personales, números de celular, la
> empresa operadora, cifras del negocio ni identificadores internos de cuentas.
>
> Última revisión completa: 5-dic-2026 (auditoría del repo).

## 1. Qué es Enganche

Marketplace colombiano para el gremio del aluminio y el vidrio. Quien tiene un
trabajo de **producción** o **instalación** lo publica; talleres, empresas e
independientes se postulan; el autor elige a uno ("se enganchan"), coordinan
por chat y, al terminar, se califican.

- Dueño y cofundador: **Douglas** (ingeniero mecánico en sistemas vidriados,
  CEO). Claude ha sido co-creador del código desde sept-2026.
- La empresa operadora (la misma dueña de la cuenta de Wompi) y cuándo
  nombrarla están en la memoria privada del proyecto. En marketing y redes
  Enganche se presenta solo, sin ligarse a otra empresa.
- Lanzamiento público: 22-nov-2026. Web: **https://enganchecolombia.com**
  (también `enganche.vercel.app`). Es una PWA; aún no está en Google Play
  (`public/.well-known/assetlinks.json` ya está listo para la app Android).
- Especificación original del producto: [`SPEC.md`](SPEC.md). Historia por
  fases: [`../README.md`](../README.md).

### Cómo gana dinero

| Concepto | Regla | Dónde está |
|---|---|---|
| Comisión | 3 % del valor, la paga **solo quien ejecuta** (el ganador) al completarse el trabajo | `app/api/publicaciones/[id]/completar/route.ts` |
| Periodo de gracia | 30 días sin comisión **por usuario**, desde su primer trabajo completado | migración `0023` |
| Urgente | **Gratis para todos hasta el 22-ene-2027 incluido** (Douglas, 26-dic-2026: nadie pagaba los $12.000), luego $20.000 automáticamente con link de Wompi. Gratis: el autor lo pide sin ver precio ni link, la solicitud queda `pendiente` y **el admin la aprueba o la rechaza en `/admin`**; al aprobarla sale el aviso a los cercanos. Mientras sea gratis, el premio de referidos no se gasta. La fecha se cambia solo en ese archivo | `lib/pagos/precioUrgente.ts` |
| Referidos | Cada usuario tiene su enlace `/i/CODIGO` (pantalla `/referidos`). Quien se registra por ese enlace queda anotado; cuando sube su foto de perfil, quien lo invitó gana **una publicación urgente gratis, una sola por usuario** aunque traiga varios colegas (Douglas, 15-dic-2026; índice de la migración `0049`) (crédito en `creditos_premio`, se usa con el botón "Marcar como urgente gratis"). El tipo `destacada` está previsto pero ese producto no existe todavía. Desde dic-2026 el registro tiene el campo "Código de quien te invitó" (prellenado desde el enlace o `?ref=`), porque el enlace guarda el código en el navegador donde se abre y se perdía si la persona se registraba en otro (p. ej. abre en WhatsApp y se registra en Chrome): por eso la tabla `referidos` quedó en 0 la primera semana. Toda cuenta tiene código desde el registro (migración `0050` para las anteriores), y cada visita al enlace deja una línea `referido: visita al enlace` en los logs de Vercel. | `lib/referidos/` |
| Mínimos por m² | Instalación 15.000; producción en planta del ofertante 12.000; en taller del postulante 15.000. m² obligatorio | `lib/constants/precios.ts` |

> Texto de marca (decisión de Douglas, 11-dic-2026): no se usa la palabra «regateo». En el formulario de publicar y en los videos se dice «Pon un valor justo, acorde al mercado. Enganche protege un mínimo por metro cuadrado». La web de inicio y `docs/SPEC.md` ya usan el mismo lenguaje («valor justo», Douglas lo aprobó el 11-dic-2026). La casilla de publicar/editar ahora dice «Requiere seguridad social al día (ARL / EPS)» (Douglas, 11-dic-2026; antes decía «seguridad / registro de acceso»; la columna sigue llamándose `requiere_seguridad`).

Los pagos van por **links de pago de Wompi** (un link de un solo uso por
comisión o Urgente) y el webhook `/api/webhooks/wompi` los confirma solo. Sin
Wompi queda el flujo manual: el usuario marca "pagada" y el admin confirma en
`/admin`.

### Regla de cierre y calificación (Douglas, 11-dic-2026; vale para todos)

- Al cerrar un trabajo el ejecutor recibe aviso push **siempre**, también con comisión $0 (mes de bienvenida). Con comisión > 0 recibe el de "Comisión pendiente".
- Al calificar, quien recibe la calificación (autor o ejecutor) recibe aviso push, y si aún no calificó se le invita a hacerlo.
- Con comisión $0 la pantalla dice "Sin comisión: no debes pagar nada", nunca "Pendiente de pago". Código: `lib/reglas/avisosCierre.ts`, `lib/reglas/comision.ts` (con tests).

## 2. Arquitectura

- **Next.js 16** (App Router, React 19, TypeScript). Ojo: Next 16 cambió
  APIs; leer `node_modules/next/dist/docs/` antes de escribir código.
- **PostgreSQL + PostGIS en Supabase** (consultas por cercanía con
  `ST_DWithin`). Acceso con `pg` directo (`lib/db.ts`), sin ORM. RLS activado
  en todas las tablas y sin políticas: solo el servidor (con `DATABASE_URL`)
  lee y escribe; el navegador nunca habla con la base.
- **Supabase Storage**: bucket público `avatares` (fotos de perfil) y privado
  `adjuntos-ofertas` (planos, fotos, PDF; enlaces firmados de 10 min).
- **Vercel**: hosting, logs y un cron diario (`vercel.json`, 8:00 UTC = 3:00 AM
  Colombia) que avisa y expira ofertas inactivas (15 días) y limpia tablas de
  límites.
- **Sesión**: sin contraseña. Código de 6 dígitos al celular → cookie httpOnly
  firmada con JWT (30 días). `AUTH_SECRET` firma todo y además genera las
  claves de avisos push (cambiarlo cierra todas las sesiones y apaga los push).
- **Avisos push** (Web Push, `lib/push/`): postulaciones, elegido, mensajes,
  avisos del admin y **alertas al admin** cuando otp.com falla.

### Pantallas principales (`app/`)

`/` inicio · `/entrar` código · `/registro` perfil nuevo · `/feed` ofertas
cercanas · `/publicar` · `/publicaciones/[id]` detalle, postular, elegir,
completar, calificar, garantía, Urgente, adjuntos · `/publicaciones/[id]/chat`
· `/postulaciones` · `/mis-publicaciones` · `/perfil/[id]` · `/admin`
(comisiones, Urgentes) · `/admin/ofertas` (moderación) · `/admin/estadisticas`
· `/terminos` · `/privacidad`.

### Tablas clave

`usuarios` (es_admin marca a Douglas), `publicaciones`, `postulaciones`,
`mensajes`, `calificaciones`, `comisiones`, `garantias`, `impulsos_urgentes`,
`publicacion_adjuntos`, `push_suscripciones`, `avisos_usuario`, `otps`
(código propio, solo WhatsApp/desarrollo), `rate_limits` (límites y métricas
de ingreso), `otp_solicitudes_ip`, `otp_canal_elegido`.

## 3. Servicios y cuentas (sin secretos)

| Servicio | Qué hace | Identificadores |
|---|---|---|
| GitHub | Código | `DOUGLAS292/Enganche` (público), rama `main` |
| Vercel | Hosting | proyecto `enganche`, dominio `enganchecolombia.com` |
| Supabase | Base y archivos | proyecto "Enganche", región sa-east-1 |
| otp.com | SMS del código de ingreso | app "Enganche Colombia"; el contacto está en el correo oficial |
| Wompi | Cobros | cuenta de la empresa operadora, producción |
| Meta píxel / CAPI | Medir registros desde anuncios | píxel "Enganche Web" (su ID es público en la página) |
| Meta WhatsApp | Código y avisos por WhatsApp (aún no activo) | portafolio `enganche.app`, app "Enganche API". IDs y número de la API en la memoria privada (al número nunca se le instala la app) |
| Correo oficial | Trámites con proveedores | `enganche.app.contacto@gmail.com` |

### Variables de entorno (Vercel → Production)

| Variable | Para qué | Estado al 5-dic-2026 |
|---|---|---|
| `DATABASE_URL` | Conexión a Postgres (pooler) | ✅ |
| `AUTH_SECRET` | Firma sesiones, códigos y claves push | ✅ |
| `OTP_COM_API_KEY` | SMS (único canal activo) | ✅ (el código quita espacios/saltos de línea) |
| `OTP_DEV_ALLOWLIST` | Números que entran si no hay ningún canal | ✅ |
| `SUPABASE_URL` | URL **https** de la API de Supabase (no la de la base) | ✅ corregida 4-dic |
| `SUPABASE_ANON_KEY` | Subir fotos de perfil | ✅ |
| `SUPABASE_SERVICE_ROLE_KEY` | Adjuntos de ofertas (secreta) | ✅ (se pegó con salto de línea; el código ya lo limpia) |
| `WOMPI_LLAVE_PRIVADA`, `WOMPI_SECRETO_EVENTOS` | Cobros y webhook | ✅ |
| `CRON_SECRET` | Protege el cron diario | ✅ |
| `INTEGRACION_VENTAS_SECRETO`, `INTEGRACION_VENTAS_USUARIO_ID` | Publicar ofertas de ventas desde un sistema externo (`docs/INTEGRACION_VENTAS.md`) | ✅ creadas 13-dic-2026 (migración 0037 aplicada) |
| `NEXT_PUBLIC_META_PIXEL_ID`, `META_CAPI_TOKEN` | Píxel y API de conversiones | ✅ |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_OTP_TEMPLATE` | Código por WhatsApp | Existen pero vacías/incompletas → canal apagado |
| `WHATSAPP_AVISO_*_TEMPLATE` (7 avisos) | Avisos por WhatsApp | ❌ no existen → los avisos solo quedan en el log |
| `ANTHROPIC_API_KEY`, `SOPORTE_IA_ACTIVO`, `SOPORTE_IA_SOLO_PARA`, `SOPORTE_IA_MAX_DIA`, `SOPORTE_AVISO_CELULAR`, `SOPORTE_IA_PAUSA_HORAS`, `SOPORTE_WHATSAPP_PUBLICO` (botón flotante) | Asistente virtual de soporte por WhatsApp (`docs/OPERACION.md`) | Agregadas al código 15-dic-2026; apagado hasta que Douglas apruebe |

`.env.example` documenta cada variable. Una clave `otp_test_` en producción
apaga el SMS a propósito (dejaría entrar a cualquiera con 123456).

## 4. Cómo diagnosticar fallas

**"No me llega el código"** (la falla más común):
1. Probar en **enganchecolombia.com/entrar**, nunca en una vista previa.
2. `GET /api/auth/otp/canales` debe responder `["sms"]`. Si sale vacío, falta
   o está mal `OTP_COM_API_KEY`.
3. Logs de Vercel: cada envío aceptado deja `otp.com aceptó el envío:
   otp_id=… canal=…`. Con ese `otp_id` se busca el envío en el panel de otp.com.
   Errores 401/402/403 = clave o saldo; 5xx = otp.com caído (llega push al admin).
4. Medir en Supabase: en `rate_limits`, bucket `otp_sms_celular` (pedidos)
   frente a `otp_verificar` (gente que escribió un código). **Muchos pedidos y
   cero verificaciones = otp.com acepta pero el SMS no llega.** Desde el
   5-dic (PR #18) eso dispara una alerta push al admin: ≥3 celulares en 2 h y
   ningún código escrito (`lib/auth/vigilanciaSms.ts`, máximo una cada 2 h).
5. En `/entrar` el usuario puede reenviar el código a los 30 s (PR #19); cada
   reenvío es un SMS nuevo (la llave de idempotencia incluye el intento).
6. Respaldo por WhatsApp de otp.com (PRs #20, #21, #23): la pantalla dice por
   dónde llegó el código, hay un botón "Recibir el código por WhatsApp" y el
   reenvío usa `POST /otp/resend`. **Ojo:** otp.com marca los SMS como
   "Entregado, esperando código" aunque no lleguen, así que el respaldo no
   salta solo; hay que ofrecerlo al usuario o poner WhatsApp como canal
   principal en las Rutas del panel de otp.com.
7. Celulares que solo reciben SMS (variable `OTP_SOLO_SMS` en Vercel, p. ej.
   el número de la API de WhatsApp, que es la cuenta admin): el envío sale por
   la ruta normal y se pasa a SMS con `POST /otp/resend {"channel":"sms"}`; si
   otp.com pide esperar (429), la función espera hasta ~20 s. Log:
   `otp.com pasó el envío a SMS: otp_id=…`.
8. Si falla el sitio o la base, `.github/workflows/salud.yml` revisa cada 30
   minutos `/api/health` y `/entrar` y GitHub avisa por correo.

**Subir fotos o adjuntos falla**: revisar `SUPABASE_URL` (debe ser la URL
`https://<proyecto>.supabase.co`, no la cadena `postgres://`) y
`SUPABASE_SERVICE_ROLE_KEY`.

**La página no carga / errores**: `GET /api/health` prueba la base. Luego
Vercel → errores y logs de producción. Supabase → logs y avisos de seguridad.

**Antes de fusionar**: el CI (`.github/workflows/ci.yml`) corre lint, tipos,
tests de reglas críticas y build.

**Un pago no se confirmó**: en Wompi, la "URL de eventos" debe ser
`https://enganchecolombia.com/api/webhooks/wompi`. El webhook rechaza (401)
eventos sin firma válida.

## 5. Historial de incidentes

- **1–2 dic 2026**: fotos y adjuntos fallaban porque `SUPABASE_URL` tenía la
  cadena de la base en vez de la URL https. Corregido 4-dic.
- **4 dic 2026, desde ~2 PM Colombia**: otp.com acepta los SMS pero no llegan.
  No fue un despliegue ni falta de saldo. PR #15 agregó el log del
  `otp_id` y dejó el botón "Enviar código" siempre activo. Reclamo enviado a
  otp.com (5-dic 02:45 UTC) pidiendo revisar la ruta y activar WhatsApp como
  respaldo. **Al 5-dic 02:45 UTC seguía sin resolverse**: 15 pedidos desde las
  2 PM del 4-dic y 0 códigos escritos. Detalle: [`OPERACION.md`](OPERACION.md).

- **27 dic 2026**: al aprobar un Urgente en una ciudad con muchos usuarios,
  parte de los avisos a los cercanos no salió (`timeout exceeded when trying to
  connect`). Causa: se lanzaba un aviso por persona, todos a la vez, y cada uno
  hacía sus propias consultas; con 5 conexiones y la base en otra región, la
  fila pasaba de los 5 s de espera. Ahora una consulta trae todos los
  dispositivos y otra anota el resultado. **Regla: para avisar a varias
  personas usar `enviarPushAUsuarios` (`lib/push/enviar.ts`) o `conLimite`
  (`lib/conLimite.ts`), nunca `Promise.all` con un envío por persona.** El log
  de cada Urgente dice cuántas personas había cerca, cuántos dispositivos
  tenían avisos activos y a cuántos llegó.

## 6. Estado y pendientes (5-dic-2026)

**PRs abiertos (borrador)**
- #29 Avisos push: contar entregas y alertar si la solicitud de Urgente no llega.
- #12 Código por WhatsApp en modo prueba con respaldo a SMS. Espera: plantilla
  `enganche_codigo` aprobada, token permanente (bloqueado por la confirmación
  por SMS de Meta) y el "hazlo" de Douglas.
- #5 Videos de marketing (guiones y scripts; sin cambios a la app).

**Pendientes de Douglas / proveedores**
1. Respuesta de otp.com y documentos de la empresa para verificar la marca.
2. Revisión de Meta del número de la API y las **8 plantillas** de
   WhatsApp (1 de autenticación + 7 de avisos).
3. Decidir el precio del Urgente antes del 22-ene-2027 (el 23 deja de ser
   gratis y vale $20.000 solo).
4. Coexistencia (app WhatsApp Business + API en el mismo número): choca con la
   regla 2; no hacer nada sin su confirmación explícita.
5. Google Play; cuenta de Wompi propia de Enganche.
6. Primera prueba real de adjuntos desde su celular.

## 7. Vacíos y deuda técnica detectados (auditoría 5-dic-2026)

| # | Vacío | Riesgo | Recomendación |
|---|---|---|---|
| 1 | Un solo canal de ingreso (SMS) | Alto: si el SMS falla nadie entra (pasó el 4-dic) | Alerta y reenvío ya hechos (PR #18, #19). Falta un segundo canal: WhatsApp de otp.com o segundo proveedor |
| 2 | Avisos por WhatsApp sin plantillas: la solicitud de Urgente al admin, "comisión pendiente" al ganador y "por expirar" al autor **no le llegan a nadie** | Medio: dinero y ofertas que se pierden en silencio | Mientras Meta aprueba, enviar esos avisos también por push |
| 3 | ✅ Resuelto (PR #28): hay CI, lint y tests de reglas críticas. Aún no hay tests del flujo de ingreso ni del webhook de Wompi | Bajo | Agregar esos dos |
| 4 | Migraciones: el historial de Supabase no coincide con `db/migrations` (0001–0012, 0036–0038 se aplicaron a mano) y no hay tabla `_migrations` | Medio: `npm run migrate` en producción reaplicaría todo | Ver regla en `CLAUDE.md`; a futuro, registrar las aplicadas |
| 5 | `README.md` desactualizado (dice "Fase 1 WhatsApp", no menciona otp.com, Wompi, push, adjuntos) | Bajo: confunde a quien llega nuevo | Este archivo es la fuente actual; resumir el README |
| 6 | ✅ Resuelto (PR #28): `npm run lint` usa ESLint directo | — | — |
| 7 | El Urgente deja de ser gratis solo el 23-ene-2027 (pasa a $20.000) | Bajo si se sabe | Decisión de Douglas antes de esa fecha |
| 8 | PostGIS en el esquema `public` (aviso de Supabase) | Bajo | Dejarlo; moverlo es riesgoso con datos en vivo |
| 9 | Alertas al admin solo por push, y solo a dispositivos con avisos activos | Medio | Confirmar que el celular de Douglas tiene avisos activos; sumar correo |
