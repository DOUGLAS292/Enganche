import { createHash } from "node:crypto";
import { obtenerIp } from "@/lib/rateLimit";

// API de conversiones de Meta: el mismo evento del píxel (lib/metaPixel.ts),
// pero enviado desde el servidor. Llega aunque el navegador bloquee el píxel
// (bloqueadores, iOS, conexión que se corta), y Meta lo une con el del
// navegador por el event_id para no contarlo dos veces.
//
// Requiere NEXT_PUBLIC_META_PIXEL_ID y META_CAPI_TOKEN. Sin alguna de las dos
// no se envía nada. Nunca se manda celular, nombre ni documento: solo datos
// técnicos del navegador y el id interno del usuario cifrado (SHA-256).
const GRAPH_VERSION = "v21.0";

function leerCookie(request: Request, nombre: string): string | undefined {
  const cookies = request.headers.get("cookie") ?? "";
  const par = cookies.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${nombre}=`));
  return par ? decodeURIComponent(par.slice(nombre.length + 1)) : undefined;
}

export async function enviarEventoServidorMeta(opciones: {
  request: Request;
  evento: string;
  eventId: string;
  usuarioId?: string;
  datos?: Record<string, string | number>;
}): Promise<void> {
  const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  const token = process.env.META_CAPI_TOKEN;
  if (!pixelId || !/^\d+$/.test(pixelId) || !token) return;

  const { request, evento, eventId, usuarioId, datos } = opciones;
  const ip = obtenerIp(request);
  const userData: Record<string, string> = {};
  if (ip !== "desconocida") userData.client_ip_address = ip;
  const agente = request.headers.get("user-agent");
  if (agente) userData.client_user_agent = agente;
  const fbp = leerCookie(request, "_fbp");
  if (fbp) userData.fbp = fbp;
  const fbc = leerCookie(request, "_fbc");
  if (fbc) userData.fbc = fbc;
  if (usuarioId) userData.external_id = createHash("sha256").update(usuarioId).digest("hex");

  const cuerpo = {
    data: [
      {
        event_name: evento,
        event_time: Math.floor(Date.now() / 1000),
        event_id: eventId,
        action_source: "website",
        event_source_url: request.headers.get("referer") ?? undefined,
        user_data: userData,
        custom_data: datos,
      },
    ],
    // Para probar en Events Manager → Probar eventos sin ensuciar los datos.
    ...(process.env.META_CAPI_TEST_CODE ? { test_event_code: process.env.META_CAPI_TEST_CODE } : {}),
  };

  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${pixelId}/events?access_token=${encodeURIComponent(token)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) console.error("[meta-capi]", evento, res.status, await res.text().catch(() => ""));
  } catch (err) {
    // Medir nunca puede tumbar el registro: solo se deja en los logs.
    console.error("[meta-capi]", evento, err);
  }
}
