import { normalizarCelularCO } from "@/lib/validation/telefono";

// Envía el código OTP por WhatsApp usando la Cloud API de Meta.
//
// Requiere una plantilla de mensaje categoría "Authentication" ya aprobada en
// Meta Business Manager (ver README § Fase 1) y las variables de entorno
// WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_OTP_TEMPLATE.
// Mientras esas credenciales no estén configuradas, el código se imprime en
// la consola del servidor. En desarrollo local además viaja en la respuesta
// de la API para probar el flujo completo sin WhatsApp real.
//
// En producción eso NUNCA ocurre: devolver el código en la respuesta deja
// entrar a cualquier cuenta solo con escribir su número. Sin WhatsApp
// configurado, producción solo deja pedir código a los números de
// OTP_DEV_ALLOWLIST (separados por coma), y aun para ellos el código solo
// queda en los logs del servidor (Vercel → Logs), nunca en pantalla — si
// saliera en pantalla, cualquiera que conozca ese número entraría.

const GRAPH_VERSION = "v21.0";
// Si Meta no responde en este tiempo se pasa al SMS (la función tiene 10 s en total).
const TIMEOUT_WHATSAPP_MS = 4_000;

export function whatsappConfigurado(): boolean {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_OTP_TEMPLATE
  );
}

// Modo prueba: con WHATSAPP_OTP_SOLO_PARA (números separados por coma) el
// código por WhatsApp solo se usa para esos números, y la pantalla de ingreso
// no muestra la opción de WhatsApp al público. Sirve mientras se usa el número
// de prueba de Meta, que solo entrega a los 5 destinatarios verificados allá.
// Vacía o sin definir = WhatsApp para todos (cuando haya número propio).
function listaPruebaWhatsApp(): string[] | null {
  const crudo = (process.env.WHATSAPP_OTP_SOLO_PARA ?? "").trim();
  if (!crudo) return null;
  return crudo
    .split(",")
    .map((n) => normalizarCelularCO(n))
    .filter((n): n is string => Boolean(n));
}

// WhatsApp aparece como opción para todos en la pantalla de ingreso.
export function whatsappPublico(): boolean {
  return whatsappConfigurado() && listaPruebaWhatsApp() === null;
}

// En modo prueba, este celular está en la lista y recibe el código por WhatsApp
// aunque la pantalla le haya ofrecido solo SMS.
export function enListaPruebaWhatsApp(celular: string): boolean {
  const lista = listaPruebaWhatsApp();
  return whatsappConfigurado() && lista !== null && lista.includes(celular);
}

function esProduccion(): boolean {
  return process.env.NODE_ENV === "production";
}

// Solo en desarrollo local el código viaja en la respuesta de la API.
export function otpEnModoDesarrollo(): boolean {
  return !esProduccion() && !whatsappConfigurado() && !process.env.OTP_COM_API_KEY;
}

// Si este celular puede pedir código ahora mismo. Con algún canal configurado
// (WhatsApp o SMS) o en desarrollo local, cualquiera; en producción sin canal,
// solo los números de la lista blanca.
export function puedePedirOtp(celular: string, hayCanalConfigurado: boolean): boolean {
  if (hayCanalConfigurado || !esProduccion()) return true;
  const lista = (process.env.OTP_DEV_ALLOWLIST ?? "")
    .split(",")
    .map((n) => normalizarCelularCO(n))
    .filter((n): n is string => Boolean(n));
  return lista.includes(celular);
}

export async function enviarOtpWhatsApp(celular: string, codigo: string): Promise<void> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const template = process.env.WHATSAPP_OTP_TEMPLATE;
  const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || "es";

  if (!token || !phoneNumberId || !template) {
    console.log(`[Enganche] WhatsApp no configurado todavía — código OTP para ${celular}: ${codigo}`);
    return;
  }

  const destino = celular.replace("+", "");

  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(TIMEOUT_WHATSAPP_MS),
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: destino,
      type: "template",
      template: {
        name: template,
        language: { code: templateLang },
        components: [
          { type: "body", parameters: [{ type: "text", text: codigo }] },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: codigo }] },
        ],
      },
    }),
  });

  if (!res.ok) {
    const detalle = await res.text();
    throw new Error(`Falló el envío por WhatsApp (${res.status}): ${detalle}`);
  }
}
