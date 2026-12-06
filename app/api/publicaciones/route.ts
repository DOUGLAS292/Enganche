import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import { regionParaCiudad, normalizarCiudad } from "@/lib/constants/regiones";
import { excedioLimite, registrarIntento } from "@/lib/rateLimit";
import { minimoPorM2, valorMinimo } from "@/lib/constants/precios";
import { formatCOP } from "@/lib/format";
import { validarNotaAdicional } from "@/lib/validation/notasAdicionales";

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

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
  const sistemaOProyecto = String(body?.sistemaOProyecto ?? "").trim();
  const cantidad = String(body?.cantidad ?? "").trim();
  const valorOfertado = Number(body?.valorOfertado);
  const ciudad = normalizarCiudad(String(body?.ciudad ?? ""));
  const lat = body?.lat != null && Number.isFinite(Number(body.lat)) ? Number(body.lat) : null;
  const lng = body?.lng != null && Number.isFinite(Number(body.lng)) ? Number(body.lng) : null;
  const fechaInicio = body?.fechaInicio ? String(body.fechaInicio) : null;
  const fechaFin = body?.fechaFin ? String(body.fechaFin) : null;
  const requiereSeguridad = Boolean(body?.requiereSeguridad);
  const mtr2Raw = body?.mtr2 != null && body.mtr2 !== "" ? Number(body.mtr2) : null;
  const mtr2 = mtr2Raw != null && Number.isFinite(mtr2Raw) && mtr2Raw > 0 ? mtr2Raw : null;
  const LUGARES_FABRICACION = ["instalaciones_ofertante", "taller_postulante"];
  const lugarFabricacionRaw = body?.lugarFabricacion ? String(body.lugarFabricacion) : null;
  // Solo aplica a producción: en instalación el trabajo siempre es en la
  // obra del cliente, no hay ambigüedad de dónde se fabrica.
  const lugarFabricacion = tipoTrabajo === "produccion" ? lugarFabricacionRaw : null;

  if (
    !TIPOS_TRABAJO.includes(tipoTrabajo) ||
    !NIVELES_SISTEMA.includes(nivelSistema) ||
    !sistemaOProyecto ||
    sistemaOProyecto.length > 200 ||
    !Number.isInteger(Number(cantidad)) ||
    Number(cantidad) <= 0 ||
    !ciudad ||
    !Number.isFinite(valorOfertado) ||
    valorOfertado <= 0 ||
    valorOfertado > 10_000_000_000 ||
    mtr2 == null ||
    (tipoTrabajo === "produccion" && !LUGARES_FABRICACION.includes(lugarFabricacionRaw ?? ""))
  ) {
    return NextResponse.json({ ok: false, error: "Completa los campos obligatorios." }, { status: 400 });
  }
  // Un valor irreal para los metros indicados confunde a quienes se postulan y
  // daña la confianza en el mercado: se rechaza con una explicación clara.
  const minimo = minimoPorM2(tipoTrabajo, lugarFabricacionRaw);
  if (minimo && valorOfertado < valorMinimo(mtr2, minimo)) {
    return NextResponse.json(
      {
        ok: false,
        error: `Para ${mtr2} m² ${minimo.descripcion}, el valor de referencia mínimo es ${formatCOP(valorMinimo(mtr2, minimo))} (${formatCOP(minimo.porM2)} por m²). Revisa los metros cuadrados o el valor ofertado.`,
      },
      { status: 400 }
    );
  }
  if ((fechaInicio && !FECHA_ISO.test(fechaInicio)) || (fechaFin && !FECHA_ISO.test(fechaFin))) {
    return NextResponse.json({ ok: false, error: "Las fechas no son válidas." }, { status: 400 });
  }
  const nota = validarNotaAdicional(body?.notasAdicionales);
  if (!nota.ok) {
    return NextResponse.json({ ok: false, error: nota.error }, { status: 400 });
  }
  if (fechaInicio && fechaFin && fechaFin < fechaInicio) {
    return NextResponse.json({ ok: false, error: "La fecha de finalización no puede ser antes de la de inicio." }, { status: 400 });
  }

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
    nota.valor,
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

  return NextResponse.json({ ok: true, id: creado.rows[0].id });
}
