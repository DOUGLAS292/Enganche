import { NextResponse, after } from "next/server";
import { enviarPushAUsuario } from "@/lib/push/enviar";
import { query } from "@/lib/db";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";

// El autor abre un chat privado con un postulante ANTES de elegir. Solo el
// autor puede abrirlo; no hay límite de postulantes ni de chats por oferta.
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
    return NextResponse.json({ ok: false, error: "Esta oferta ya no está abierta." }, { status: 400 });
  }

  const postulacion = await query(
    "select 1 from postulaciones where publicacion_id = $1 and postulante_id = $2 and estado = 'pendiente'",
    [id, postulanteId]
  );
  if (!postulacion.rows[0]) {
    return NextResponse.json({ ok: false, error: "Ese postulante ya no está disponible." }, { status: 400 });
  }

  const creado = await query(
    `insert into chats_previos (publicacion_id, postulante_id) values ($1, $2)
     on conflict do nothing returning postulante_id`,
    [id, postulanteId]
  );

  if (creado.rows[0]) {
    // Hablar con un postulante cuenta como actividad: la oferta no expira
    // en plena conversación.
    await query("update publicaciones set ultima_actividad_en = now(), aviso_expiracion_enviado = false where id = $1", [id]);
    after(() =>
      enviarPushAUsuario(postulanteId, {
        titulo: "Quieren hablar contigo 💬",
        cuerpo: `Quien publicó "${fila.sistema_o_proyecto}" abrió un chat contigo antes de elegir.`,
        url: `/publicaciones/${id}/chat`,
        tag: `hablar-${id}`,
      })
    );
  }

  return NextResponse.json({ ok: true });
}
