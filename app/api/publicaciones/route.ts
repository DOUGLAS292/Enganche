import { NextResponse, after } from "next/server";
import { query } from "@/lib/db";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import { regionParaCiudad, normalizarCiudad } from "@/lib/constants/regiones";
import { excedioLimite, registrarIntento } from "@/lib/rateLimit";
import { validarCamposOferta } from "@/lib/validation/oferta";
import { enviarEventoServidorMeta } from "@/lib/metaCapi";
import { randomUUID } from "node:crypto";

const TIPOS_TRABAJO = ["produccion", "instalacion"];
const NIVELES_SISTEMA = ["tradicional", "superior", "especializada"];
const LIMITE_PUBLICACIONES = 20;
const VENTANA_PUBLICACIONES_MS = 24 * 60 * 60 * 1000; // 1 día

export async function GET(request: Request) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const lat = searchParams.get("lat");
  const lng = searchParams.get("lng");
  const radioKm = Number(searchParams.get("radioKm") ?? "10") || 10;
  const ciudad = searchParams.get("ciudad")?.trim();
  const tipoTrabajo = searchParams.get("tipoTrabajo");
  const nivelSistema = searchParams.get("nivelSistema");

  const condiciones: string[] = ["p.estado = 'abierta'"];
  const params: unknown[] = [];

  if (tipoTrabajo && TIPOS_TRABAJO.includes(tipoTrabajo)) {
    params.push(tipoTrabajo);
    condiciones.push(`p.tipo_trabajo = $${params.length}`);
  }
  if (nivelSistema && NIVELES_SISTEMA.includes(nivelSistema)) {
    params.push(nivelSistema);
    condiciones.push(`p.nivel_sistema = $${params.length}`);
  }

  let distanciaSelect = "null as distancia_m";
  // Las ofertas "Urgente" confirmadas quedan siempre fijadas arriba,
  // sin importar el resto del orden ni las ofertas nuevas que entren.
  let orderBy = "es_urgente desc, p.creado_en desc";
  const tieneLatLng = lat && lng && !Number.isNaN(Number(lat)) && !Number.isNaN(Number(lng));

  if (tieneLatLng) {
    params.push(Number(lng), Number(lat));
    const lngIdx = params.length - 1;
    const latIdx = params.length;
    const punto = `ST_SetSRID(ST_MakePoint($${lngIdx}, $${latIdx}), 4326)::geography`;
    distanciaSelect = `case when p.ubicacion is not null then ST_Distance(p.ubicacion, ${punto}) end as distancia_m`;
    params.push(radioKm * 1000);
    const radioIdx = params.length;

    // Una oferta sin ubicación guardada (compartirla al publicar es opcional)
    // no debe desaparecer del feed, pero tampoco debe aparecerle a cualquiera
    // en cualquier ciudad del país solo por no tener GPS: se muestra por
    // cercanía cuando tiene ubicación, y por coincidencia de ciudad
    // declarada (la del buscador, tomada de su propio perfil) cuando no.
    const miCiudad = await query<{ ciudad: string | null }>("select ciudad from usuarios where id = $1", [usuarioId]);
    const ciudadBuscador = miCiudad.rows[0]?.ciudad;
    if (ciudadBuscador) {
      params.push(ciudadBuscador);
      condiciones.push(
        `((p.ubicacion is not null and ST_DWithin(p.ubicacion, ${punto}, $${radioIdx})) or (p.ubicacion is null and p.ciudad ilike $${params.length}))`
      );
    } else {
      condiciones.push(`p.ubicacion is not null and ST_DWithin(p.ubicacion, ${punto}, $${radioIdx})`);
    }
    orderBy = "es_urgente desc, distancia_m asc nulls last, p.creado_en desc";
  } else if (ciudad) {
    params.push(`%${ciudad}%`);
    condiciones.push(`p.ciudad ilike $${params.length}`);
  }

  const sql = `
    select
      p.id, p.tipo_trabajo, p.nivel_sistema, p.sistema_o_proyecto, p.cantidad, p.mtr2,
      p.tiempo_entrega, p.valor_ofertado, p.ciudad, p.region, p.creado_en, p.lugar_fabricacion,
      u.nombre_razon_social as autor_nombre, u.rating_promedio as autor_rating,
      u.trabajos_completados as autor_trabajos, u.verificado as autor_verificado,
      exists(
        select 1 from impulsos_urgentes iu
        where iu.publicacion_id = p.id and iu.estado = 'confirmada'
          and iu.confirmada_en > now() - interval '48 hours'
      ) as es_urgente,
      ${distanciaSelect}
    from publicaciones p
    join usuarios u on u.id = p.autor_id
    where ${condiciones.join(" and ")}
    order by ${orderBy}
    limit 100
  `;

  const result = await query(sql, params);
  return NextResponse.json({ ok: true, publicaciones: result.rows });
}

export async function POST(request: Request) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const tipoTrabajo = String(body?.tipoTrabajo ?? "");
  const nivelSistema = String(body?.nivelSistema ?? "");
  const ciudad = normalizarCiudad(String(body?.ciudad ?? ""));
  const lat = body?.lat != null && Number.isFinite(Number(body.lat)) ? Number(body.lat) : null;
  const lng = body?.lng != null && Number.isFinite(Number(body.lng)) ? Number(body.lng) : null;

  if (!TIPOS_TRABAJO.includes(tipoTrabajo) || !NIVELES_SISTEMA.includes(nivelSistema) || !ciudad) {
    return NextResponse.json({ ok: false, error: "Completa los campos obligatorios." }, { status: 400 });
  }
  const validacion = validarCamposOferta(body, tipoTrabajo);
  if (!validacion.ok) {
    return NextResponse.json({ ok: false, error: validacion.error }, { status: 400 });
  }
  const { sistemaOProyecto, cantidad, valorOfertado, mtr2, lugarFabricacion, fechaInicio, fechaFin, requiereSeguridad, notasAdicionales } =
    validacion.datos;

  if (await excedioLimite("publicaciones", usuarioId, LIMITE_PUBLICACIONES, VENTANA_PUBLICACIONES_MS)) {
    return NextResponse.json(
      { ok: false, error: "Alcanzaste el límite de publicaciones nuevas por hoy. Intenta mañana." },
      { status: 429 }
    );
  }

  const region = regionParaCiudad(ciudad);

  const params: unknown[] = [
    usuarioId,
    tipoTrabajo,
    nivelSistema,
    sistemaOProyecto,
    cantidad,
    valorOfertado,
    ciudad,
    region,
    fechaInicio,
    fechaFin,
    requiereSeguridad,
    mtr2,
    lugarFabricacion,
    notasAdicionales,
  ];

  let ubicacionExpr = "null";
  if (lat != null && lng != null) {
    params.push(lng, lat);
    ubicacionExpr = `ST_SetSRID(ST_MakePoint($${params.length - 1}, $${params.length}), 4326)::geography`;
  }

  const creado = await query<{ id: string }>(
    `insert into publicaciones
       (autor_id, tipo_trabajo, nivel_sistema, sistema_o_proyecto, cantidad,
        valor_ofertado, ciudad, region, fecha_inicio, fecha_fin,
        requiere_seguridad, mtr2, lugar_fabricacion, notas_adicionales, ubicacion, estado, creado_en)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, ${ubicacionExpr}, 'abierta', now())
     returning id`,
    params
  );
  await registrarIntento("publicaciones", usuarioId);

  // Medición para Meta (solo servidor, sin datos personales): así los anuncios
  // pueden optimizarse por ofertas publicadas y no solo por registros.
  after(() =>
    enviarEventoServidorMeta({
      request,
      evento: "OfertaPublicada",
      eventId: randomUUID(),
      usuarioId,
      datos: { content_name: tipoTrabajo },
    })
  );

  return NextResponse.json({ ok: true, id: creado.rows[0].id });
}
