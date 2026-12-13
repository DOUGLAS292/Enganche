import { NextResponse, after } from "next/server";
import { query } from "@/lib/db";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import { enviarEventoServidorMeta } from "@/lib/metaCapi";
import { randomUUID } from "node:crypto";
import { crearPublicacion, NIVELES_SISTEMA, TIPOS_TRABAJO } from "@/lib/publicaciones/crear";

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
  const resultado = await crearPublicacion(usuarioId, body);
  if (!resultado.ok) {
    return NextResponse.json({ ok: false, error: resultado.error }, { status: resultado.status });
  }
  // Medición para Meta (solo servidor, sin datos personales): permite optimizar
  // anuncios por ofertas publicadas y no solo por registros.
  after(() =>
    enviarEventoServidorMeta({ request, evento: "OfertaPublicada", eventId: randomUUID(), usuarioId })
  );
  return NextResponse.json({ ok: true, id: resultado.id });
}
