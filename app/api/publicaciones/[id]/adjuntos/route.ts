import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { excedioLimite, registrarIntento } from "@/lib/rateLimit";
import {
  MAXIMO_ADJUNTOS_POR_OFERTA,
  TAMANO_MAXIMO_ADJUNTO,
  adjuntosConfigurados,
  crearEnlaceSubida,
  esTipoAdjunto,
  extensionPara,
  listarAdjuntos,
  obtenerOferta,
  puedeEditarAdjuntos,
  puedeVerAdjuntos,
  usuarioYAdmin,
} from "@/lib/storage/adjuntos";

const LIMITE_SUBIDAS_DIA = 40;
const VENTANA_DIA_MS = 24 * 60 * 60 * 1000;

// Lista los adjuntos que el usuario tiene derecho a ver.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const sesion = await usuarioYAdmin();
  if (!sesion) return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });

  const { id } = await params;
  const oferta = await obtenerOferta(id);
  if (!oferta) return NextResponse.json({ ok: false, error: "No encontrada." }, { status: 404 });
  if (!puedeVerAdjuntos(oferta, sesion.usuarioId, sesion.esAdmin)) {
    return NextResponse.json({ ok: true, adjuntos: [] });
  }
  const adjuntos = await listarAdjuntos(id, oferta.autor_id === sesion.usuarioId);
  return NextResponse.json({ ok: true, adjuntos });
}

// Paso 1 de la subida: el autor avisa qué archivo va a subir; si todo está
// bien, se reserva el registro y se le entrega un enlace de subida temporal
// para esa ruta exacta. El archivo viaja directo del celular a Supabase.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const sesion = await usuarioYAdmin();
  if (!sesion) return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });

  if (!adjuntosConfigurados()) {
    return NextResponse.json({ ok: false, error: "La subida de archivos aún no está activada." }, { status: 503 });
  }

  const { id } = await params;
  const oferta = await obtenerOferta(id);
  if (!oferta) return NextResponse.json({ ok: false, error: "No encontrada." }, { status: 404 });
  if (!puedeEditarAdjuntos(oferta, sesion.usuarioId)) {
    return NextResponse.json({ ok: false, error: "Solo quien publicó puede agregar archivos a una oferta activa." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const tipo = String(body?.tipo ?? "");
  const tamano = Number(body?.tamano);
  const nombre = String(body?.nombre ?? "")
    .replace(/[\u0000-\u001f<>]/g, "")
    .trim()
    .slice(0, 120) || "archivo";

  if (!esTipoAdjunto(tipo)) {
    return NextResponse.json({ ok: false, error: "Solo se aceptan PDF, JPG, PNG o WEBP." }, { status: 400 });
  }
  if (!Number.isFinite(tamano) || tamano <= 0 || tamano > TAMANO_MAXIMO_ADJUNTO) {
    return NextResponse.json({ ok: false, error: "Cada archivo puede pesar máximo 10 MB." }, { status: 400 });
  }

  // Cuenta los listos y los que se están subiendo ahora mismo (una subida
  // abandonada deja de contar a las 2 horas, cuando vence su enlace).
  const conteo = await query<{ total: string }>(
    `select count(*) as total from publicacion_adjuntos
     where publicacion_id = $1
       and (estado = 'listo' or creado_en > now() - interval '2 hours')`,
    [id]
  );
  if (Number(conteo.rows[0]?.total ?? 0) >= MAXIMO_ADJUNTOS_POR_OFERTA) {
    return NextResponse.json(
      { ok: false, error: `Una oferta puede tener máximo ${MAXIMO_ADJUNTOS_POR_OFERTA} archivos.` },
      { status: 400 }
    );
  }

  if (await excedioLimite("adjuntos", sesion.usuarioId, LIMITE_SUBIDAS_DIA, VENTANA_DIA_MS)) {
    return NextResponse.json({ ok: false, error: "Alcanzaste el límite de archivos por hoy. Intenta mañana." }, { status: 429 });
  }

  const ruta = `${id}/${randomUUID()}.${extensionPara(tipo)}`;
  const enlace = await crearEnlaceSubida(ruta);
  if (!enlace) {
    return NextResponse.json({ ok: false, error: "No se pudo preparar la subida. Intenta de nuevo." }, { status: 502 });
  }

  const creado = await query<{ id: string }>(
    `insert into publicacion_adjuntos (publicacion_id, autor_id, ruta, nombre_original, tipo, tamano_bytes)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [id, sesion.usuarioId, ruta, nombre, tipo, Math.round(tamano)]
  );
  await registrarIntento("adjuntos", sesion.usuarioId);

  return NextResponse.json({ ok: true, adjuntoId: creado.rows[0].id, urlSubida: enlace });
}
