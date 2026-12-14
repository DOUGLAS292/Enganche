// Mensajes que la gente le escribe al número de WhatsApp de Enganche
// (línea de soporte). Meta los manda al webhook /api/webhooks/whatsapp.
// Aquí van solo funciones puras (sin red ni base de datos), probadas en
// entrantes.test.ts.

import { createHmac, timingSafeEqual } from "crypto";

// Meta firma cada aviso con la clave secreta de la app (App Secret):
// cabecera X-Hub-Signature-256 = "sha256=<hmac hex del cuerpo tal cual>".
// Sin esta verificación cualquiera podría meter mensajes falsos.
export function verificarFirmaMeta(cuerpo: string, cabecera: string | null, secreto: string): boolean {
  if (!cabecera || !secreto) return false;
  const [algoritmo, firma] = cabecera.split("=", 2);
  if (algoritmo !== "sha256" || !firma || !/^[0-9a-f]{64}$/i.test(firma)) return false;
  const calculada = createHmac("sha256", secreto).update(cuerpo, "utf8").digest();
  const recibida = Buffer.from(firma, "hex");
  return recibida.length === calculada.length && timingSafeEqual(calculada, recibida);
}

// Comparación en tiempo constante para el token de verificación y el de
// diagnóstico.
export function tokenCoincide(recibido: string | null | undefined, esperado: string | undefined): boolean {
  if (!recibido || !esperado) return false;
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type MensajeEntrante = {
  wamid: string;
  celular: string; // +57XXXXXXXXXX
  nombre: string | null;
  tipo: string; // text, image, audio, button, interactive...
  texto: string | null;
  recibidoEn: Date;
  telefonoNegocioId: string | null;
};

export type EstadoEnvio = {
  wamid: string;
  estado: string; // sent, delivered, read, failed
  codigoError: string | null;
};

type Valor = {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  messages?: {
    id?: string;
    from?: string;
    timestamp?: string;
    type?: string;
    text?: { body?: string };
    button?: { text?: string };
    interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
    image?: { caption?: string };
    video?: { caption?: string };
    document?: { caption?: string; filename?: string };
  }[];
  statuses?: { id?: string; status?: string; errors?: { code?: number }[] }[];
};

export type AvisoMeta = {
  object?: string;
  entry?: { changes?: { field?: string; value?: Valor }[] }[];
};

function valores(aviso: AvisoMeta): Valor[] {
  if (aviso?.object !== "whatsapp_business_account") return [];
  return (aviso.entry ?? []).flatMap((e) => (e.changes ?? []).filter((c) => c.field === "messages").map((c) => c.value ?? {}));
}

function textoDe(m: NonNullable<Valor["messages"]>[number]): string | null {
  const t =
    m.text?.body ??
    m.button?.text ??
    m.interactive?.button_reply?.title ??
    m.interactive?.list_reply?.title ??
    m.image?.caption ??
    m.video?.caption ??
    m.document?.caption ??
    m.document?.filename ??
    null;
  return t ? t.slice(0, 4000) : null;
}

export function extraerMensajes(aviso: AvisoMeta): MensajeEntrante[] {
  const salida: MensajeEntrante[] = [];
  for (const v of valores(aviso)) {
    const nombres = new Map((v.contacts ?? []).map((c) => [c.wa_id ?? "", c.profile?.name ?? null]));
    for (const m of v.messages ?? []) {
      const digitos = (m.from ?? "").replace(/\D/g, "");
      if (!m.id || !digitos) continue;
      const segundos = Number(m.timestamp);
      salida.push({
        wamid: m.id,
        celular: `+${digitos}`,
        nombre: nombres.get(m.from ?? "")?.slice(0, 200) ?? null,
        tipo: (m.type ?? "desconocido").slice(0, 40),
        texto: textoDe(m),
        recibidoEn: Number.isFinite(segundos) && segundos > 0 ? new Date(segundos * 1000) : new Date(),
        telefonoNegocioId: v.metadata?.phone_number_id ?? null,
      });
    }
  }
  return salida;
}

export function extraerEstados(aviso: AvisoMeta): EstadoEnvio[] {
  const salida: EstadoEnvio[] = [];
  for (const v of valores(aviso)) {
    for (const s of v.statuses ?? []) {
      if (!s.id || !s.status) continue;
      const codigo = s.errors?.[0]?.code;
      salida.push({ wamid: s.id, estado: s.status, codigoError: codigo !== undefined ? String(codigo) : null });
    }
  }
  return salida;
}
