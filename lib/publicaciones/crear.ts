import { query } from "@/lib/db";
import { regionParaCiudad, normalizarCiudad } from "@/lib/constants/regiones";
import { excedioLimite, registrarIntento } from "@/lib/rateLimit";
import { validarCamposOferta } from "@/lib/validation/oferta";
import { otorgarPremioSiAplica } from "@/lib/referidos/referidos";

// Crear una oferta: una sola función para la pantalla "Publicar una oferta"
// (POST /api/publicaciones) y para la integración de ventas
// (POST /api/integraciones/ventas). Así las dos vías aceptan exactamente lo
// mismo y pasan por las mismas reglas: campos obligatorios, mínimo por m²,
// notas sin datos de contacto y límite de publicaciones por día.

export const TIPOS_TRABAJO = ["produccion", "instalacion"];
export const NIVELES_SISTEMA = ["tradicional", "superior", "especializada"];
const LIMITE_PUBLICACIONES = 20;
const VENTANA_PUBLICACIONES_MS = 24 * 60 * 60 * 1000; // 1 día

export type ResultadoCrear = { ok: true; id: string } | { ok: false; status: number; error: string };

export async function crearPublicacion(
  usuarioId: string,
  body: Record<string, unknown> | null,
  opciones: { referenciaExterna?: string | null } = {}
): Promise<ResultadoCrear> {
  const tipoTrabajo = String(body?.tipoTrabajo ?? "");
  const nivelSistema = String(body?.nivelSistema ?? "");
  const ciudad = normalizarCiudad(String(body?.ciudad ?? ""));
  const lat = body?.lat != null && Number.isFinite(Number(body.lat)) ? Number(body.lat) : null;
  const lng = body?.lng != null && Number.isFinite(Number(body.lng)) ? Number(body.lng) : null;

  if (!TIPOS_TRABAJO.includes(tipoTrabajo) || !NIVELES_SISTEMA.includes(nivelSistema) || !ciudad) {
    return { ok: false, status: 400, error: "Completa los campos obligatorios." };
  }
  const validacion = validarCamposOferta(body, tipoTrabajo);
  if (!validacion.ok) {
    return { ok: false, status: 400, error: validacion.error };
  }
  const { sistemaOProyecto, cantidad, valorOfertado, mtr2, lugarFabricacion, fechaInicio, fechaFin, requiereSeguridad, notasAdicionales } =
    validacion.datos;

  if (await excedioLimite("publicaciones", usuarioId, LIMITE_PUBLICACIONES, VENTANA_PUBLICACIONES_MS)) {
    return { ok: false, status: 429, error: "Alcanzaste el límite de publicaciones nuevas por hoy. Intenta mañana." };
  }

  const region = regionParaCiudad(ciudad);
  const referenciaExterna = opciones.referenciaExterna ?? null;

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

  // referencia_externa solo la llena la integración de ventas (migración
  // 0037). Desde la pantalla no se nombra la columna, así esta vía sigue
  // funcionando igual aunque la migración todavía no esté aplicada.
  let columnaReferencia = "";
  let valorReferencia = "";
  if (referenciaExterna) {
    params.push(referenciaExterna);
    columnaReferencia = ", referencia_externa";
    valorReferencia = `, $${params.length}`;
  }

  let ubicacionExpr = "null";
  if (lat != null && lng != null) {
    params.push(lng, lat);
    ubicacionExpr = `ST_SetSRID(ST_MakePoint($${params.length - 1}, $${params.length}), 4326)::geography`;
  }

  const creado = await query<{ id: string }>(
    `insert into publicaciones
       (autor_id, tipo_trabajo, nivel_sistema, sistema_o_proyecto, cantidad,
        valor_ofertado, ciudad, region, fecha_inicio, fecha_fin,
        requiere_seguridad, mtr2, lugar_fabricacion, notas_adicionales${columnaReferencia},
        ubicacion, estado, creado_en)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14${valorReferencia}, ${ubicacionExpr}, 'abierta', now())
     returning id`,
    params
  );
  await registrarIntento("publicaciones", usuarioId);
  // Si quien publica ya trajo un referido cumplido, con esta oferta gana el
  // premio por referidos (uno por usuario). Nunca bloquea la publicación.
  await otorgarPremioSiAplica(usuarioId);

  return { ok: true, id: creado.rows[0].id };
}
