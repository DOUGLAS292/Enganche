import { NextResponse, after } from "next/server";
import { enviarPushAUsuario } from "@/lib/push/enviar";
import { enviarWhatsAppMensajeNuevo } from "@/lib/whatsapp/notificaciones";
import { query } from "@/lib/db";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import { excedioLimite, registrarIntento } from "@/lib/rateLimit";
import { obtenerAccesoChat } from "@/lib/chat/acceso";
import { ocultarContacto } from "@/lib/chat/ocultarContacto";

const LIMITE_MENSAJES = 30;
const VENTANA_MENSAJES_MS = 10 * 60 * 1000; // 10 minutos

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });
  }
  const { id } = await params;

  const con = new URL(request.url).searchParams.get("con");
  const acceso = await obtenerAccesoChat(id, usuarioId, con);
  if (!acceso) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });
  }

  // El chat es personal entre el autor y el ganador ACTUAL — si la oferta
  // se reabrió y se eligió a alguien distinto antes, esos mensajes son de
  // otra persona y no deben verse aquí.
  const result = await query<{ contenido: string }>(
    `select m.id, m.emisor_id, m.contenido, m.creado_en, u.nombre_razon_social as emisor_nombre
     from mensajes m
     join usuarios u on u.id = m.emisor_id
     where m.publicacion_id = $1 and m.ganador_id = $2
     order by m.creado_en asc
     limit 200`,
    [id, acceso.hiloId]
  );
  // Los números de los usuarios no se ven nunca, tampoco en mensajes viejos.
  const mensajes = result.rows.map((m) => ({ ...m, contenido: ocultarContacto(m.contenido).texto }));

  // Marca como leído hasta ahora: abrir el chat es lo que hace desaparecer
  // el aviso de "mensajes nuevos" en el resto de la app.
  if (!acceso.previo) {
    await query(
      `insert into mensajes_leidos (usuario_id, publicacion_id, leido_hasta)
       values ($1, $2, now())
       on conflict (usuario_id, publicacion_id) do update set leido_hasta = now()`,
      [usuarioId, id]
    );
  } else {
    await query(
      `update chats_previos set ${acceso.esAutor ? "autor_leido_hasta" : "postulante_leido_hasta"} = now()
       where publicacion_id = $1 and postulante_id = $2`,
      [id, acceso.hiloId]
    );
  }

  return NextResponse.json({ ok: true, mensajes });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });
  }
  const { id } = await params;

  const body = await request.json().catch(() => null);
  const acceso = await obtenerAccesoChat(id, usuarioId, body?.con ? String(body.con) : null);
  if (!acceso) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });
  }

  const original = String(body?.contenido ?? "").trim();
  const { texto: contenido, ocultado } = ocultarContacto(original);
  if (!contenido) {
    return NextResponse.json({ ok: false, error: "Escribe un mensaje." }, { status: 400 });
  }
  if (contenido.length > 2000) {
    return NextResponse.json({ ok: false, error: "El mensaje es demasiado largo." }, { status: 400 });
  }

  if (await excedioLimite("mensajes", usuarioId, LIMITE_MENSAJES, VENTANA_MENSAJES_MS)) {
    return NextResponse.json(
      { ok: false, error: "Estás enviando mensajes muy rápido. Espera un momento." },
      { status: 429 }
    );
  }
  await registrarIntento("mensajes", usuarioId);

  // Se etiqueta con el ganador actual: si la oferta se reabre y se elige a
  // otra persona más adelante, este mensaje sigue perteneciendo a esta
  // ronda, no a la nueva.
  await query("insert into mensajes (publicacion_id, emisor_id, contenido, ganador_id) values ($1, $2, $3, $4)", [
    id,
    usuarioId,
    contenido,
    acceso.hiloId,
  ]);

  // Aviso a la otra persona del chat (nunca se incluye el texto del mensaje).
  const destinatarioId = acceso.contraparteId;
  if (acceso.previo) {
    await query("update publicaciones set ultima_actividad_en = now(), aviso_expiracion_enviado = false where id = $1", [id]);
  }
  after(() =>
    enviarPushAUsuario(destinatarioId, {
      titulo: "Mensaje nuevo 💬",
      cuerpo: "Tienes un mensaje nuevo en el chat de un trabajo.",
      url: acceso.esAutor ? `/publicaciones/${id}/chat?con=${acceso.hiloId}` : `/publicaciones/${id}/chat`,
      tag: `mensaje-${id}-${acceso.hiloId}`,
    })
  );
  after(() => enviarWhatsAppMensajeNuevo(destinatarioId, id, acceso.hiloId));

  return NextResponse.json({
    ok: true,
    aviso: ocultado
      ? "Ocultamos un número o dato de contacto. En Enganche los números no se comparten por el chat."
      : undefined,
  });
}
