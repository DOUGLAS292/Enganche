import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import { validarNotaAdicional } from "@/lib/validation/notasAdicionales";
import { excedioLimite, registrarIntento } from "@/lib/rateLimit";
import { puedeVerAdjuntos, usuarioYAdmin } from "@/lib/storage/adjuntos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });
  }

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ ok: false, error: "No encontrada." }, { status: 404 });
  }

  const result = await query(
    `select
       p.id, p.tipo_trabajo, p.nivel_sistema, p.sistema_o_proyecto, p.cantidad,
       p.tiempo_entrega, p.valor_ofertado, p.ciudad, p.region, p.estado, p.creado_en,
       p.autor_id, p.ganador_id, p.notas_adicionales,
       u.nombre_razon_social as autor_nombre, u.rating_promedio as autor_rating,
       u.trabajos_completados as autor_trabajos, u.verificado as autor_verificado
     from publicaciones p
     join usuarios u on u.id = p.autor_id
     where p.id = $1`,
    [id]
  );

  const publicacion = result.rows[0];
  if (!publicacion) {
    return NextResponse.json({ ok: false, error: "No encontrada." }, { status: 404 });
  }

  // Las notas siguen la misma regla de visibilidad que los adjuntos: abiertas
  // para todos los usuarios registrados; después solo autor, elegido y admins.
  const acceso = await usuarioYAdmin();
  if (!acceso || !puedeVerAdjuntos({ autor_id: publicacion.autor_id, ganador_id: publicacion.ganador_id, estado: publicacion.estado }, usuarioId, acceso.esAdmin)) {
    publicacion.notas_adicionales = null;
  }
  delete publicacion.ganador_id;

  return NextResponse.json({ ok: true, publicacion });
}

// Edita las notas adicionales. Solo el autor, y solo mientras la oferta está
// abierta y sin ganador. La condición se repite dentro del UPDATE para que
// no se pueda editar si la oferta cambió de estado justo en ese momento.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });
  }
  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ ok: false, error: "No encontrada." }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !("notasAdicionales" in body)) {
    return NextResponse.json({ ok: false, error: "Falta el campo de notas." }, { status: 400 });
  }
  const nota = validarNotaAdicional((body as { notasAdicionales: unknown }).notasAdicionales);
  if (!nota.ok) {
    return NextResponse.json({ ok: false, error: nota.error }, { status: 400 });
  }

  const fila = (await query<{ autor_id: string; estado: string; ganador_id: string | null }>(
    "select autor_id, estado, ganador_id from publicaciones where id = $1",
    [id]
  )).rows[0];
  if (!fila || fila.autor_id !== usuarioId) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });
  }
  if (fila.estado !== "abierta" || fila.ganador_id) {
    return NextResponse.json(
      { ok: false, error: "Las notas solo se pueden editar mientras la oferta está abierta y sin elegido." },
      { status: 409 }
    );
  }

  if (await excedioLimite("notas_adicionales", usuarioId, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ ok: false, error: "Demasiados cambios seguidos. Intenta en un rato." }, { status: 429 });
  }

  const actualizada = await query(
    `update publicaciones set notas_adicionales = $1
     where id = $2 and autor_id = $3 and estado = 'abierta' and ganador_id is null
     returning id`,
    [nota.valor, id, usuarioId]
  );
  if (!actualizada.rows[0]) {
    return NextResponse.json({ ok: false, error: "La oferta cambió de estado, intenta de nuevo." }, { status: 409 });
  }
  await registrarIntento("notas_adicionales", usuarioId);

  return NextResponse.json({ ok: true, notasAdicionales: nota.valor });
}
