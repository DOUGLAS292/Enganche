import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import {
  TAMANO_MAXIMO_ADJUNTO,
  borrarArchivos,
  infoArchivo,
  obtenerOferta,
  puedeEditarAdjuntos,
  usuarioYAdmin,
} from "@/lib/storage/adjuntos";

// Paso 2 de la subida: el navegador avisa que terminó. Se comprueba en
// Supabase que el archivo de verdad existe, con el tipo y tamaño permitidos,
// y solo entonces se muestra en la oferta.
export async function POST(_request: Request, { params }: { params: Promise<{ id: string; adjuntoId: string }> }) {
  const sesion = await usuarioYAdmin();
  if (!sesion) return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });

  const { id, adjuntoId } = await params;
  const oferta = await obtenerOferta(id);
  if (!oferta || !/^[0-9a-f-]{36}$/i.test(adjuntoId)) {
    return NextResponse.json({ ok: false, error: "No encontrado." }, { status: 404 });
  }
  if (!puedeEditarAdjuntos(oferta, sesion.usuarioId)) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });
  }

  const r = await query<{ ruta: string; tipo: string; estado: string }>(
    "select ruta, tipo, estado from publicacion_adjuntos where id = $1 and publicacion_id = $2",
    [adjuntoId, id]
  );
  const adjunto = r.rows[0];
  if (!adjunto) return NextResponse.json({ ok: false, error: "No encontrado." }, { status: 404 });
  if (adjunto.estado === "listo") return NextResponse.json({ ok: true });

  const info = await infoArchivo(adjunto.ruta);
  if (!info) {
    return NextResponse.json({ ok: false, error: "El archivo no llegó completo. Intenta subirlo de nuevo." }, { status: 400 });
  }
  if (info.tamano > TAMANO_MAXIMO_ADJUNTO || (info.tipo && info.tipo !== adjunto.tipo)) {
    await borrarArchivos([adjunto.ruta]);
    await query("delete from publicacion_adjuntos where id = $1", [adjuntoId]);
    return NextResponse.json({ ok: false, error: "El archivo no es válido." }, { status: 400 });
  }

  await query("update publicacion_adjuntos set estado = 'listo', tamano_bytes = $2 where id = $1", [adjuntoId, info.tamano]);
  return NextResponse.json({ ok: true });
}
