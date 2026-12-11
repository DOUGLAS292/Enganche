# Código de ingreso por WhatsApp

Enganche ya puede mandar el código de 6 dígitos del ingreso por WhatsApp, con
el SMS (otp.com) como respaldo. Nada cambia en la página hasta que pongas las
variables de abajo en Vercel.

## Datos de Meta (no son secretos)

- App: **Enganche API** (id 2206183036636410), portafolio **enganche.app**
- Número de prueba: +1 555 182-7345
- Phone Number ID: `1407857439087223`
- WhatsApp Business Account ID: `2263491567912220` (el código no lo necesita;
  sirve para crear la plantilla y revisar en Meta)

## 1. Crear la plantilla en Meta

En [WhatsApp Manager → Plantillas de mensajes](https://business.facebook.com/wa/manage/message-templates/)
(portafolio enganche.app, cuenta de WhatsApp **Enganche**):

1. **Crear plantilla** → categoría **Autenticación**.
2. Tipo: **Código de un solo uso** con botón **Copiar código**.
3. Nombre: `enganche_codigo` (minúsculas y guion bajo).
4. Idioma: **Español** (`es`).
5. Opcional: marcar "Agregar recomendación de seguridad" y caducidad de
   5 minutos (el código de Enganche dura 5 minutos).
6. Enviar. Las de Autenticación suelen aprobarse en minutos.

Meta escribe el texto de las plantillas de autenticación (no se puede
personalizar): "*123456* es tu código de verificación." El código manda el
número en el cuerpo y en el botón de copiar, que es lo que pide este tipo de
plantilla.

## 2. Variables en Vercel

Proyecto **enganche** → Settings → Environment Variables → Production:

| Variable | Valor | ¿Sensitive? |
|---|---|---|
| `WHATSAPP_ACCESS_TOKEN` | El token (temporal de 24 h para probar, permanente del usuario del sistema "Enganche Api" después) | **Sí** |
| `WHATSAPP_PHONE_NUMBER_ID` | `1407857439087223` | No |
| `WHATSAPP_OTP_TEMPLATE` | `enganche_codigo` | No |
| `WHATSAPP_OTP_TEMPLATE_LANG` | `es` (solo si la plantilla quedó en otro idioma, p. ej. `es_MX`) | No |
| `WHATSAPP_OTP_SOLO_PARA` | Tus números verificados en Meta, separados por coma: `3163681716,3153543454` | No |

Después de guardar, hay que hacer **Redeploy** para que se apliquen.

El token nunca va en el chat ni en el repositorio.

## Cómo se comporta

- **Con `WHATSAPP_OTP_SOLO_PARA` (modo prueba, mientras usamos el número de
  Meta):** el público sigue viendo solo "Enviar código por SMS". Los números de
  la lista reciben el código por WhatsApp. Así pruebas sin que los usuarios
  reales elijan un canal que no les va a llegar (el número de prueba solo
  entrega a los 5 destinatarios verificados en Meta).
- **Sin `WHATSAPP_OTP_SOLO_PARA` (cuando haya número propio aprobado):** la
  pantalla muestra dos botones, "Recibir por WhatsApp" y "Recibir por SMS".
- **Si WhatsApp falla** (token vencido, plantilla sin aprobar, Meta caído o
  tarda más de 4 s): el código sale por SMS automáticamente y llega una alerta
  push a los administradores. La persona igual entra.
- Para apagar WhatsApp: borra `WHATSAPP_OTP_TEMPLATE` en Vercel y redeploy.

## Para abrirlo a todos los usuarios

1. Token permanente del usuario del sistema (el de 24 h se vence y cae al SMS).
2. Número propio de Enganche registrado en la cuenta de WhatsApp Business, con
   nombre visible aprobado y método de pago en Meta. Cambiar
   `WHATSAPP_PHONE_NUMBER_ID` al del número nuevo y volver a crear la plantilla
   si Meta lo pide.
3. Borrar `WHATSAPP_OTP_SOLO_PARA`.

Costo: Meta cobra cada mensaje de autenticación (en Colombia, del orden de
centavos de dólar; revisar la tabla de precios de Meta). Suele salir más barato
que el SMS.
