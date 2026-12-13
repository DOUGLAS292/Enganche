import { NextResponse, after } from "next/server";
import { enviarPushAUsuario } from "@/lib/push/enviar";
import { enviarWhatsAppFuisteElegido } from "@/lib/whatsapp/notificaciones";
import { query } from "@/lib/db";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });
  }
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const postulanteId = String(body?.postulanteId ?? "");
  if (!postulanteId) {
    return NextResponse.json({ ok: false, error: "Falta el postulante." }, { status: 400 });
  }

  const publicacion = await query<{ autor_id: string; estado: string; sistema_o_proyecto: string }>(
    "select autor_id, estado, sistema_o_proyecto from publicaciones where id = $1",
    [id]
  );
  const fila = publicacion.rows[0];
  if (!fila || fila.autor_id !== usuarioId) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });
  }
  if (fila.estado !== "abierta") {
    return NextResponse.json(
      { ok: false, error: "Esta oferta ya no está abierta para elegir postulante." },
      { status: 400 }
    );
  }

  const postulacion = await query(
    "select 1 from postulaciones where publicacion_id = $1 and postulante_id = $2 and estado = 'pendiente'",
    [id, postulanteId]
  );
  if (!postulacion.rows[0]) {
    return NextResponse.json({ ok: false, error: "Ese postulante ya no está disponible." }, { status: 400 });
  }

  const actualizada = await query(
    "update publicaciones set estado = 'en_proceso', ganador_id = $1 where id = $2 and estado = 'abierta' returning id",
    [postulanteId, id]
  );
  if (!actualizada.rows[0]) {
    return NextResponse.json({ ok: false, error: "La oferta cambió de estado, intenta de nuevo." }, { status: 409 });
  }

  await query(
    "update postulaciones set estado = 'elegida', notificado = false where publicacion_id = $1 and postulante_id = $2",
    [id, postulanteId]
  );

  // A quienes tenían un chat abierto con el autor antes de elegir, se les
  // avisa que la oferta ya tiene elegido (su chat se cierra).
  const conChat = await query<{ postulante_id: string }>(
    "select postulante_id from chats_previos where publicacion_id = $1 and postulante_id != $2",
    [id, postulanteId]
  );
  after(async () => {
    for (const c of conChat.rows) {
      await enviarPushAUsuario(c.postulante_id, {
        titulo: "La oferta ya tiene elegido",
        cuerpo: `"${fila.sistema_o_proyecto}" ya eligió a otra persona. Gracias por postularte.`,
        url: `/publicaciones/${id}`,
        tag: `cerrada-${id}`,
      });
    }
  });

  after(() =>
    enviarPushAUsuario(postulanteId, {
      titulo: "¡Te eligieron! 🎉",
      cuerpo: `Te eligieron para "${fila.sistema_o_proyecto}". Entra al chat para coordinar.`,
      url: `/publicaciones/${id}`,
      tag: `elegido-${id}`,
    })
  );
  after(() => enviarWhatsAppFuisteElegido(postulanteId, fila.sistema_o_proyecto, id));

  return NextResponse.json({ ok: true });
}
