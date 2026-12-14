import { NextResponse } from "next/server";
import { AVISOS, IDIOMA_PLANTILLAS, nombrePlantilla, plantillaUsable, type ClaveAviso } from "@/lib/whatsapp/plantillas";
import { tokenCoincide } from "@/lib/whatsapp/entrantes";

// Diagnóstico de WhatsApp para soporte técnico: qué plantillas aprobó Meta,
// cuáles avisos quedan activos y si el webhook tiene sus claves. Solo
// responde con la cabecera Authorization: Bearer <WHATSAPP_DIAGNOSTICO_TOKEN>.
// No devuelve claves ni tokens.

export const dynamic = "force-dynamic";

const GRAPH = "https://graph.facebook.com/v21.0";

type Plantilla = { name?: string; status?: string; category?: string; language?: string };

async function graph<T>(ruta: string, token: string): Promise<{ ok: boolean; status: number; datos: T | null }> {
  try {
    const res = await fetch(`${GRAPH}/${ruta}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    const datos = res.ok ? ((await res.json()) as T) : null;
    return { ok: res.ok, status: res.status, datos };
  } catch {
    return { ok: false, status: 0, datos: null };
  }
}

export async function GET(request: Request) {
  const esperado = process.env.WHATSAPP_DIAGNOSTICO_TOKEN?.trim();
  const recibido = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!tokenCoincide(recibido, esperado)) return new Response("Not found", { status: 404 });

  const env = process.env;
  const token = env.WHATSAPP_ACCESS_TOKEN?.trim() ?? "";
  const telefono = env.WHATSAPP_PHONE_NUMBER_ID?.trim() ?? "";
  const waba = env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() ?? "";

  const numero = token && telefono
    ? await graph<Record<string, unknown>>(
        `${encodeURIComponent(telefono)}?fields=display_phone_number,verified_name,quality_rating,code_verification_status,name_status`,
        token
      )
    : null;
  const plantillas = token && waba
    ? await graph<{ data?: Plantilla[] }>(
        `${encodeURIComponent(waba)}/message_templates?fields=name,status,category,language&limit=100`,
        token
      )
    : null;
  const apps = token && waba ? await graph<{ data?: unknown[] }>(`${encodeURIComponent(waba)}/subscribed_apps`, token) : null;

  const lista = plantillas?.datos?.data ?? [];
  const avisos = (Object.keys(AVISOS) as ClaveAviso[]).map((aviso) => {
    const nombre = nombrePlantilla(aviso, env);
    const enMeta = nombre ? lista.find((p) => p.name === nombre && p.language === IDIOMA_PLANTILLAS) ?? null : null;
    return {
      aviso,
      variable: AVISOS[aviso].variableEntorno,
      plantilla: nombre,
      estadoMeta: enMeta ? `${enMeta.status} / ${enMeta.category}` : nombre ? "no existe en español" : "sin configurar",
      activo: plantillaUsable(enMeta),
    };
  });

  return NextResponse.json({
    configuracion: {
      token: Boolean(token),
      telefono: Boolean(telefono),
      cuentaWhatsApp: Boolean(waba),
      webhookTokenVerificacion: Boolean(env.WHATSAPP_WEBHOOK_VERIFY_TOKEN),
      webhookClaveApp: Boolean(env.WHATSAPP_APP_SECRET),
    },
    numero: numero ? (numero.ok ? numero.datos : { error: numero.status }) : null,
    appsSuscritas: apps ? (apps.ok ? (apps.datos?.data ?? []).length : { error: apps.status }) : null,
    plantillas: plantillas
      ? plantillas.ok
        ? lista.map((p) => ({ nombre: p.name, estado: p.status, categoria: p.category, idioma: p.language }))
        : { error: plantillas.status }
      : null,
    avisos,
  });
}
