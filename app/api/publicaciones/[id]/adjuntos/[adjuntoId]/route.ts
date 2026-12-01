import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import {
  borrarArchivos,
  crearEnlaceLectura,
  obtenerOferta,
  puedeEditarAdjuntos,
  puedeVerAdjuntos,
  usuarioYAdmin,
} from "@/lib/storage/adjuntos";

type Params = { params: Promise<{ id: string; adjuntoId: string }> };

async function buscarAdjunto(id: string, adjuntoId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(adjuntoId)) return null;
  const r = await query<{ ruta: string; estado: string }>(
    "select ruta, estado from publicacion_adjuntos where id = $1 and publicacion_id = $2",
    [adjuntoId, id]
  );
  return r.rows[0] ?? null;
}

// Abrir un adjunto: se revisan sesión y permisos, y se redirige a un enlace
// firmado de Supabase que vence en 10 minutos. Así nadie puede compartir un
// enlace permanente al plano o a la foto.
export async function GET(_request: Request, { params }: Params) {
  const sesion = await usuarioYAdmin();
  if (!sesion) return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });

  const { id, adjuntoId } = await params;
  const oferta = await obtenerOferta(id);
  const adjunto = oferta ? await buscarAdjunto(id, adjuntoId) : null;
  if (!oferta || !adjunto || adjunto.estado !== "listo" || !puedeVerAdjuntos(oferta, sesion.usuarioId, sesion.esAdmin)) {
    return NextResponse.json({ ok: false, error: "No encontrado." }, { status: 404 });
  }

  const enlace = await crearEnlaceLectura(adjunto.ruta);
  if (!enlace) return NextResponse.json({ ok: false, error: "No se pudo abrir el archivo." }, { status: 502 });

  const respuesta = NextResponse.redirect(enlace, 302);
  respuesta.headers.set("Cache-Control", "private, no-store");
  respuesta.headers.set("Referrer-Policy", "no-referrer");
  return respuesta;
}

// El autor quita un adjunto de su oferta.
export async function DELETE(_request: Request, { params }: Params) {
  const sesion = await usuarioYAdmin();
  if (!sesion) return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });

  const { id, adjuntoId } = await params;
  const oferta = await obtenerOferta(id);
  const adjunto = oferta ? await buscarAdjunto(id, adjuntoId) : null;
  if (!oferta || !adjunto) return NextResponse.json({ ok: false, error: "No encontrado." }, { status: 404 });
  if (!puedeEditarAdjuntos(oferta, sesion.usuarioId)) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });
  }

  await borrarArchivos([adjunto.ruta]);
  await query("delete from publicacion_adjuntos where id = $1", [adjuntoId]);
  return NextResponse.json({ ok: true });
}
