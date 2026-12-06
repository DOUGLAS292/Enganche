import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";

// Reactivar: el dueño vuelve a abrir una oferta que canceló (por error o
// porque todavía necesita el trabajo). Solo desde 'cancelada'; adjudicada
// (en_proceso) o completada no se tocan. Reinicia el contador de 15 días
// para que no expire de inmediato. Las postulaciones se conservan: cancelar
// nunca las modificó.
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });
  }
  const { id } = await params;

  const publicacion = await query<{ autor_id: string; estado: string; ganador_id: string | null }>(
    "select autor_id, estado, ganador_id from publicaciones where id = $1",
    [id]
  );
  const fila = publicacion.rows[0];
  if (!fila || fila.autor_id !== usuarioId) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });
  }
  if (fila.estado !== "cancelada" || fila.ganador_id) {
    return NextResponse.json({ ok: false, error: "Solo puedes reabrir una oferta cancelada." }, { status: 400 });
  }

  const actualizada = await query(
    `update publicaciones
       set estado = 'abierta', ultima_actividad_en = now(), aviso_expiracion_enviado = false
     where id = $1 and estado = 'cancelada' and ganador_id is null and autor_id = $2
     returning id`,
    [id, usuarioId]
  );
  if (!actualizada.rows[0]) {
    return NextResponse.json({ ok: false, error: "La oferta cambió de estado, intenta de nuevo." }, { status: 409 });
  }

  return NextResponse.json({ ok: true });
}
