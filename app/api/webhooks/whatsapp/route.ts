import { NextResponse, after } from "next/server";
import { query } from "@/lib/db";
import { extraerEstados, extraerMensajes, tokenCoincide, verificarFirmaMeta, type AvisoMeta } from "@/lib/whatsapp/entrantes";
import { avisarMensajeNuevo, responderMensajeSoporte } from "@/lib/whatsapp/soporte/responder";
import { soporteActivoPara } from "@/lib/whatsapp/soporte/reglas";

// Webhook de WhatsApp (Meta): recibe los mensajes que la gente le escribe al
// número de Enganche (línea de soporte) y los estados de los avisos enviados.
// Endpoint público: la única defensa es la firma de Meta con la clave
// secreta de la app (WHATSAPP_APP_SECRET).

export const dynamic = "force-dynamic";
// El asistente de soporte (IA) contesta después de responderle a Meta; le
// damos tiempo suficiente para esperar al modelo.
export const maxDuration = 60;

function enmascarar(celular: string): string {
  return `***${celular.slice(-4)}`;
}

// Meta llama aquí una vez, al registrar la dirección, para comprobar que es
// nuestra: hay que devolver hub.challenge si el token coincide.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const modo = params.get("hub.mode");
  const token = params.get("hub.verify_token");
  const reto = params.get("hub.challenge");
  if (modo === "subscribe" && reto && tokenCoincide(token, process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN)) {
    return new Response(reto, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const secreto = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!secreto) {
    // Sin la clave no se puede confirmar que el aviso venga de Meta. Se
    // responde error para que Meta lo reintente cuando la clave ya esté.
    console.error("[Enganche] Webhook de WhatsApp sin WHATSAPP_APP_SECRET: aviso no procesado.");
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const cuerpo = await request.text();
  if (!verificarFirmaMeta(cuerpo, request.headers.get("x-hub-signature-256"), secreto)) {
    return NextResponse.json({ ok: false, error: "Firma inválida." }, { status: 401 });
  }

  let aviso: AvisoMeta;
  try {
    aviso = JSON.parse(cuerpo) as AvisoMeta;
  } catch {
    return NextResponse.json({ ok: true });
  }

  const telefonoPropio = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  try {
    for (const m of extraerMensajes(aviso)) {
      if (telefonoPropio && m.telefonoNegocioId && m.telefonoNegocioId !== telefonoPropio) {
        console.warn("[Enganche] Mensaje de WhatsApp para otro número del negocio: no se guarda.");
        continue;
      }
      const nuevo = await query<{ wamid: string }>(
        `insert into whatsapp_entrantes (wamid, celular, nombre, tipo, texto, recibido_en)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (wamid) do nothing
         returning wamid`,
        [m.wamid, m.celular, m.nombre, m.tipo, m.texto, m.recibidoEn.toISOString()]
      );
      console.info(`[Enganche] Mensaje de soporte por WhatsApp de ${enmascarar(m.celular)} (${m.tipo}).`);
      // Solo los mensajes nuevos (no los reintentos de Meta) reciben respuesta
      // del asistente, y solo si está encendido (SOPORTE_IA_ACTIVO).
      // Con el asistente apagado, el admin recibe un aviso push y contesta
      // desde la bandeja /admin/soporte.
      if (nuevo.rows.length > 0) {
        const mensaje = { wamid: m.wamid, celular: m.celular, nombre: m.nombre, tipo: m.tipo, texto: m.texto };
        if (soporteActivoPara(m.celular, process.env)) {
          after(() => responderMensajeSoporte(mensaje).then(() => undefined));
        } else {
          after(() => avisarMensajeNuevo(mensaje));
        }
      }
    }

    for (const e of extraerEstados(aviso)) {
      if (e.estado !== "failed") continue;
      await query(
        `update whatsapp_envios set estado = 'fallido', codigo_error = $2, actualizado_en = now()
         where wamid = $1`,
        [e.wamid, e.codigoError]
      );
    }
  } catch (err) {
    // Error de base de datos: se responde error para que Meta reintente.
    console.error("[Enganche] Error guardando aviso del webhook de WhatsApp:", (err as Error).message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
