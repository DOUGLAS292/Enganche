# Operación de Enganche

## Cuentas oficiales
- Correo oficial de Enganche: **enganche.app.contacto@gmail.com**. Todo trámite con proveedores (otp.com, Meta, Wompi) sale de esta cuenta. Enganche no debe aparecer ligado públicamente a otra empresa.

## Códigos de ingreso por SMS (otp.com)
- Proveedor: otp.com, app "Enganche Colombia". Contacto: Serkut (jefe de producto), en el hilo "Quote request: SMS API for OTP codes to Colombia" del correo oficial.
- Solo producción tiene `OTP_COM_API_KEY`. Las vistas previas de Vercel no tienen canal y su pantalla de ingreso no funciona: probar siempre en https://enganchecolombia.com/entrar.
- Cada envío aceptado deja en el log de Vercel `otp.com aceptó el envío: otp_id=… canal=…`. Con ese otp_id se busca el envío en el panel de otp.com.
- Para medir si los códigos llegan: en la base, tabla `rate_limits`, bucket `otp_sms_celular` (pedidos) frente a `otp_verificar` (gente que escribió el código). Muchos pedidos y pocas verificaciones = el SMS no está llegando.
- El remitente del SMS nunca puede decir "Enganche" (restricción legal según otp.com). Verificar la marca solo agrega el nombre dentro del texto.

## Historial
- 2026-12-04: desde las 2 PM (hora de Colombia) otp.com aceptaba los SMS pero no llegaban. 2026-12-05 02:45 UTC: se envió el reclamo a info@otp.com con copia a Serkut, pidiendo revisar la ruta y activar WhatsApp como respaldo. Pendiente: documentos de la empresa para verificar la marca, y la respuesta de otp.com.

## Chat previo a elegir (PR de chat con postulantes)
- El autor ve "Hablar" junto a cada postulante pendiente. Solo él abre el chat; el postulante responde. No hay límite de postulantes ni de chats por oferta (decisión de Douglas, 5-dic-2026: así se ve quién pesa más).
- La oferta sigue en el feed hasta elegir; hablar cuenta como actividad (no expira en plena conversación). Al elegir, los demás con chat abierto reciben un aviso y su chat se cierra.
- Los números de celular, correos y enlaces de WhatsApp/Telegram/Instagram/Facebook se ocultan SIEMPRE en el chat (antes y después de elegir, y también en mensajes viejos al leerlos): `lib/chat/ocultarContacto.ts`. El enlace de Google Maps de ubicación sí se permite.
- Tabla `chats_previos` (migración 0041). Los mensajes usan `mensajes.ganador_id` = el postulante del hilo, así que al elegirlo la conversación continúa igual.
- La 0041 ya está aplicada en producción (5-dic-2026, con apply_migration). Pendiente: aviso por WhatsApp al postulante cuando Meta apruebe las plantillas (hoy solo push).

## Avisos por WhatsApp (plantillas de Meta)

- Código: `lib/whatsapp/enviar.ts` (envío protegido) y `lib/whatsapp/plantillas.ts` (catálogo, variables y reglas). Los avisos siguen saliendo por push como antes; WhatsApp se suma solo cuando su plantilla está lista.
- Un aviso sale por WhatsApp solo si: su variable `WHATSAPP_AVISO_*_TEMPLATE` tiene el nombre de la plantilla; Meta dice que está APROBADA, es UTILITY y en español (se consulta con `WHATSAPP_BUSINESS_ACCOUNT_ID` y se guarda 15 min); la persona tiene celular válido y `usuarios.whatsapp_avisos` no está apagado; hay cupo (menos de `WHATSAPP_LIMITE_DIARIO` personas distintas en 24 h, por defecto 230; el aviso masivo de oferta urgente solo usa la mitad; máximo 6 por persona al día); y no se envió antes (clave única en `whatsapp_envios`).
- Si Meta pasa una plantilla a MARKETING, deja de enviarse sola. Si Meta responde que está pausada o no existe, se deja de intentar 1 hora.
- Nada de esto puede tumbar una acción del usuario ni el cron: cualquier falla queda en los logs de Vercel con "[Enganche]".
- Orden para encender: 1) aplicar `db/migrations/0044_whatsapp_envios.sql` en Supabase; 2) en Vercel poner `WHATSAPP_BUSINESS_ACCOUNT_ID` y la variable de cada plantilla aprobada; 3) volver a desplegar.
- Cada persona apaga o enciende sus avisos por WhatsApp con el interruptor "Avisos por WhatsApp" de su perfil (`POST /api/perfil/avisos-whatsapp`). La autorización está en el registro, en la cláusula 4 de Privacidad y en la 9 de Términos; si se agrega un aviso nuevo, actualizar esas tres listas. La plantilla de autenticación (código de ingreso) no se pudo crear con el límite actual de mensajes; el ingreso sigue por otp.com.

## Soporte por WhatsApp (mensajes que entran)

- Webhook: `app/api/webhooks/whatsapp/route.ts` (funciones puras en `lib/whatsapp/entrantes.ts`). Guarda cada mensaje que entra al número de la API en la tabla `whatsapp_entrantes` (migración 0045, RLS sin políticas: solo el backend) y marca como `fallido` en `whatsapp_envios` los avisos que Meta reporta fallidos.
- Necesita en Vercel: `WHATSAPP_WEBHOOK_VERIFY_TOKEN` (el mismo texto que se escribe en Meta al registrar la dirección) y `WHATSAPP_APP_SECRET` (Clave secreta de la app de Meta → Configuración → Básica). Sin la clave, el webhook responde 503 y Meta reintenta.
- En Meta (app de la API → WhatsApp → Configuración): dirección `https://enganchecolombia.com/api/webhooks/whatsapp` (**sin www**: www redirige y Meta no valida una dirección que redirige), el token de verificación, y suscribir el campo `messages`. La cuenta de WhatsApp debe tener la app suscrita.
- Diagnóstico: `GET /api/whatsapp/diagnostico` con `Authorization: Bearer <WHATSAPP_DIAGNOSTICO_TOKEN>` muestra qué plantillas aprobó Meta, qué avisos quedan activos y si el webhook tiene sus claves. Sin el token responde 404.
- Lo que hizo falta para que lleguen mensajes reales (15-dic-2026): publicar la app en Meta (en modo desarrollo solo llegan las pruebas del panel), activar «Suscribir webhooks» de la app en WhatsApp → Configuración de producción, y que `WHATSAPP_PHONE_NUMBER_ID` sea el identificador del número de soporte: si no coincide, el webhook descarta el mensaje con el aviso «Mensaje de WhatsApp para otro número del negocio».

### Asistente virtual de soporte (IA)

- Contesta solo los mensajes que entran, con Claude (API de Anthropic, modelo `claude-opus-5-5`). Código: `lib/whatsapp/soporte/` (`conocimiento.ts` es todo lo que sabe de Enganche: si cambia una regla o un precio, cambiarlo ahí también).
- Responde después de contestarle a Meta (`after()`), espera 4 s para juntar varios mensajes seguidos en una sola respuesta y recuerda los últimos 7 días de cada conversación (tablas `whatsapp_entrantes` y `whatsapp_soporte_respuestas`, migración 0046).
- Dice que es el asistente virtual de Enganche. No inventa precios ni promete cambios: pasa el caso a una persona si la piden, si hay una queja o un tema de dinero, si reportan a otro usuario o si no sabe. Al pasarlo: aviso push al admin (máximo uno cada 2 h por persona) y, si existe `SOPORTE_AVISO_CELULAR`, un WhatsApp a ese número (Meta solo lo entrega si ese número le escribió a la línea en las últimas 24 h).
- Mensajes sin texto (audios, fotos sin texto): respuesta fija pidiendo la pregunta por escrito.
- Variables: `ANTHROPIC_API_KEY`, `SOPORTE_IA_ACTIVO=1` para encenderlo, `SOPORTE_IA_SOLO_PARA` para probar con pocos números, `SOPORTE_IA_MAX_DIA` (40 por defecto), `SOPORTE_AVISO_CELULAR`. Sin `SOPORTE_IA_ACTIVO=1` o sin la clave no contesta nada.
- Solo puede responder dentro de las 24 h siguientes al último mensaje de la persona (regla de Meta); como contesta en segundos, siempre está dentro.
- Para apagarlo: quitar `SOPORTE_IA_ACTIVO` (o ponerle 0) y volver a desplegar.

### Bandeja de soporte del admin y botón de WhatsApp

- `/admin/soporte` (enlace en `/admin` con el número de conversaciones sin leer): lista de conversaciones, la más reciente arriba, con punto verde si hay mensajes sin leer. Abrir una conversación la marca como leída (`whatsapp_soporte_lecturas`, migración 0047).
- Desde la conversación el admin contesta y el mensaje sale por la API desde la línea de soporte (`POST /api/admin/soporte/[celular]/responder`). Solo dentro de las 24 h siguientes al último mensaje de la persona; después la pantalla dice «Ventana cerrada» y ofrece abrir el chat desde el WhatsApp propio.
- Cuando el admin contesta, el asistente deja quieta esa conversación `SOPORTE_IA_PAUSA_HORAS` (12 h por defecto) desde la última respuesta humana; en ese tiempo los mensajes nuevos solo generan aviso push.
- Avisos al admin: con el asistente apagado (o en pausa por respuesta humana), cada mensaje nuevo manda un push «Soporte WhatsApp: …» que abre la conversación (máximo uno cada 30 min por número). Requiere tener los avisos activos en el celular del admin.
- Botón flotante «¿Chateamos? Soporte» en toda la web salvo el chat y el admin (`app/BotonWhatsApp.tsx`), encima de la barra inferior cuando hay sesión. Abre `wa.me` con el número de `SOPORTE_WHATSAPP_PUBLICO`; sin esa variable no aparece (el número no va en el código porque el repo es público).
