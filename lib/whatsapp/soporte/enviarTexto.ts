// Envía un mensaje de texto libre por la API de WhatsApp (Meta). Solo
// funciona dentro de las 24 h siguientes al último mensaje de la persona
// (regla de Meta). Lo usan el asistente de soporte y la bandeja del admin.
// Nunca lanza error: devuelve el id del mensaje ("" si Meta no lo dio) o
// null si no salió.

const GRAPH = "https://graph.facebook.com/v21.0";
const TIMEOUT_META_MS = 8000;

export type DepsEnvio = {
  fetch: typeof fetch;
  env: Record<string, string | undefined>;
};

function enmascarar(celular: string): string {
  return `***${celular.slice(-4)}`;
}

export async function enviarTextoWhatsApp(destino: string, cuerpo: string, deps: DepsEnvio): Promise<string | null> {
  const token = deps.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const telefonoId = deps.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const para = destino.replace(/\D/g, "");
  if (!token || !telefonoId || para.length < 8) return null;
  try {
    const res = await deps.fetch(`${GRAPH}/${encodeURIComponent(telefonoId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: para,
        type: "text",
        text: { preview_url: false, body: cuerpo },
      }),
      signal: AbortSignal.timeout(TIMEOUT_META_MS),
    });
    const datos = (await res.json().catch(() => ({}))) as { messages?: { id?: string }[]; error?: { code?: number } };
    if (!res.ok) {
      console.error(`[Enganche] WhatsApp: Meta no aceptó el mensaje a ${enmascarar(para)} (${res.status}, código ${datos.error?.code ?? "?"}).`);
      return null;
    }
    return datos.messages?.[0]?.id ?? "";
  } catch (err) {
    console.error(`[Enganche] WhatsApp: error enviando a ${enmascarar(para)}:`, (err as Error).message);
    return null;
  }
}
