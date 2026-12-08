import { NextResponse } from "next/server";
import { query, conTransaccion } from "@/lib/db";
import { validarCamposOferta } from "@/lib/validation/oferta";
import { enviarPushAUsuario } from "@/lib/push/enviar";
import { formatCOP } from "@/lib/format";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import { validarNotaAdicional } from "@/lib/validation/notasAdicionales";
import { excedioLimite, registrarIntento } from "@/lib/rateLimit";
import { esAutor, puedeEditarOferta } from "@/lib/reglas/oferta";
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
  if (!fila || !esAutor(fila, usuarioId)) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });
  }
  if (!puedeEditarOferta(fila, usuarioId)) {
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

const ETIQUETAS_CAMBIO: Record<string, string> = {
  sistema_o_proyecto: "descripción",
  cantidad: "cantidad",
  mtr2: "m²",
  valor_ofertado: "valor",
  fecha_inicio: "fecha de inicio",
  fecha_fin: "fecha de fin",
  lugar_fabricacion: "dónde se fabrica",
  requiere_seguridad: "seguridad",
  notas_adicionales: "notas",
};
// Si cambia alguno de estos, quienes ya se postularon reciben un aviso: se
// postularon con otra información.
const CAMBIOS_QUE_AVISAN = ["valor_ofertado", "mtr2", "fecha_inicio", "fecha_fin"];

function comoTexto(v: unknown): string | null {
  if (v == null) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v);
}

// Edita la oferta completa. Solo el autor, solo con la oferta abierta y sin
// elegido. El tipo de trabajo, el nivel y la ciudad no se cambian: definen en
// qué lista aparece y qué mínimo por m² aplica; para eso se cancela y se
// publica otra. Las mismas validaciones de publicar corren aquí, en el servidor.
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });
  }
  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ ok: false, error: "No encontrada." }, { status: 404 });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "Datos no válidos." }, { status: 400 });
  }

  const actual = (await query<Record<string, unknown>>(
    `select autor_id, estado, ganador_id, tipo_trabajo, sistema_o_proyecto, cantidad, mtr2, valor_ofertado,
            fecha_inicio::text as fecha_inicio, fecha_fin::text as fecha_fin, lugar_fabricacion, requiere_seguridad, notas_adicionales
     from publicaciones where id = $1`,
    [id]
  )).rows[0];
  if (!actual || actual.autor_id !== usuarioId) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });
  }
  if (!puedeEditarOferta({ autor_id: String(actual.autor_id), estado: String(actual.estado), ganador_id: (actual.ganador_id as string | null) ?? null }, usuarioId)) {
    return NextResponse.json(
      { ok: false, error: "Solo puedes editar una oferta abierta y sin elegido." },
      { status: 409 }
    );
  }

  const v = validarCamposOferta(body as Record<string, unknown>, String(actual.tipo_trabajo));
  if (!v.ok) {
    return NextResponse.json({ ok: false, error: v.error }, { status: 400 });
  }
  const d = v.datos;

  if (await excedioLimite("editar_oferta", usuarioId, 30, 24 * 60 * 60 * 1000)) {
    return NextResponse.json({ ok: false, error: "Demasiadas ediciones por hoy. Intenta mañana." }, { status: 429 });
  }

  const nuevos: Record<string, unknown> = {
    sistema_o_proyecto: d.sistemaOProyecto,
    cantidad: d.cantidad,
    mtr2: d.mtr2,
    valor_ofertado: d.valorOfertado,
    fecha_inicio: d.fechaInicio,
    fecha_fin: d.fechaFin,
    lugar_fabricacion: d.lugarFabricacion,
    requiere_seguridad: d.requiereSeguridad,
    notas_adicionales: d.notasAdicionales,
  };
  const cambios: Record<string, { antes: string | null; despues: string | null }> = {};
  for (const campo of Object.keys(nuevos)) {
    const antes = comoTexto(actual[campo]);
    const despues = comoTexto(nuevos[campo]);
    // mtr2 y valor llegan como números o como texto numérico: se comparan como número.
    const iguales =
      campo === "mtr2" || campo === "valor_ofertado"
        ? Number(antes) === Number(despues)
        : antes === despues;
    if (!iguales) cambios[campo] = { antes, despues };
  }

  if (Object.keys(cambios).length === 0) {
    return NextResponse.json({ ok: true, sinCambios: true });
  }

  const guardada = await conTransaccion(async (q) => {
    // La condición se repite aquí para que no se pueda editar si la oferta
    // cambió de estado (por ejemplo, se eligió a alguien) justo en este momento.
    const r = await q(
      `update publicaciones
          set sistema_o_proyecto = $1, cantidad = $2, mtr2 = $3, valor_ofertado = $4,
              fecha_inicio = $5, fecha_fin = $6, lugar_fabricacion = $7, requiere_seguridad = $8,
              notas_adicionales = $9
        where id = $10 and autor_id = $11 and estado = 'abierta' and ganador_id is null
        returning id`,
      [d.sistemaOProyecto, d.cantidad, d.mtr2, d.valorOfertado, d.fechaInicio, d.fechaFin, d.lugarFabricacion, d.requiereSeguridad, d.notasAdicionales, id, usuarioId]
    );
    if (!r.rows[0]) return false;
    await q("insert into publicacion_cambios (publicacion_id, autor_id, cambios) values ($1, $2, $3::jsonb)", [id, usuarioId, JSON.stringify(cambios)]);
    return true;
  });
  if (!guardada) {
    return NextResponse.json({ ok: false, error: "La oferta cambió de estado, intenta de nuevo." }, { status: 409 });
  }
  await registrarIntento("editar_oferta", usuarioId);

  // Aviso a quienes ya se postularon (sin esperar: un aviso fallido no debe
  // tumbar la edición).
  const avisan = Object.keys(cambios).filter((c) => CAMBIOS_QUE_AVISAN.includes(c));
  let avisados = 0;
  if (avisan.length > 0) {
    const postulantes = await query<{ postulante_id: string }>(
      "select postulante_id from postulaciones where publicacion_id = $1 and estado = 'pendiente'",
      [id]
    );
    avisados = postulantes.rows.length;
    const lista = avisan.map((c) => ETIQUETAS_CAMBIO[c]).join(", ");
    const cuerpo =
      cambios.valor_ofertado && avisan.length === 1
        ? `El valor ahora es ${formatCOP(d.valorOfertado)}. Revisa si sigues interesado.`
        : `Cambió: ${lista}. Revisa si sigues interesado.`;
    await Promise.all(
      postulantes.rows.map((p) =>
        enviarPushAUsuario(p.postulante_id, { titulo: "Una oferta a la que te postulaste cambió", cuerpo, url: `/publicaciones/${id}`, tag: `oferta-editada-${id}` })
      )
    );
  }

  return NextResponse.json({ ok: true, cambios: Object.keys(cambios), avisados });
}
