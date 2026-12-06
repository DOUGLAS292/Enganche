import { minimoPorM2, valorMinimo } from "@/lib/constants/precios";
import { formatCOP } from "@/lib/format";
import { validarNotaAdicional } from "@/lib/validation/notasAdicionales";

// Campos de una oferta que el autor llena al publicar y que también puede
// corregir después (ver PUT /api/publicaciones/[id]). Una sola función para
// los dos caminos: así publicar y editar nunca aceptan cosas distintas.
// Siempre se ejecuta en el servidor; la pantalla solo avisa antes.

export const LUGARES_FABRICACION = ["instalaciones_ofertante", "taller_postulante"];
const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

export type CamposOferta = {
  sistemaOProyecto: string;
  cantidad: string;
  valorOfertado: number;
  mtr2: number;
  lugarFabricacion: string | null;
  fechaInicio: string | null;
  fechaFin: string | null;
  requiereSeguridad: boolean;
  notasAdicionales: string | null;
};

export type ResultadoOferta = { ok: true; datos: CamposOferta } | { ok: false; error: string };

export function validarCamposOferta(body: Record<string, unknown> | null, tipoTrabajo: string): ResultadoOferta {
  const sistemaOProyecto = String(body?.sistemaOProyecto ?? "").trim();
  const cantidad = String(body?.cantidad ?? "").trim();
  const valorOfertado = Number(body?.valorOfertado);
  const fechaInicio = body?.fechaInicio ? String(body.fechaInicio) : null;
  const fechaFin = body?.fechaFin ? String(body.fechaFin) : null;
  const requiereSeguridad = Boolean(body?.requiereSeguridad);
  const mtr2Raw = body?.mtr2 != null && body.mtr2 !== "" ? Number(body.mtr2) : null;
  const mtr2 = mtr2Raw != null && Number.isFinite(mtr2Raw) && mtr2Raw > 0 ? mtr2Raw : null;
  const lugarFabricacionRaw = body?.lugarFabricacion ? String(body.lugarFabricacion) : null;
  // Solo aplica a producción: en instalación el trabajo siempre es en la
  // obra del cliente, no hay ambigüedad de dónde se fabrica.
  const lugarFabricacion = tipoTrabajo === "produccion" ? lugarFabricacionRaw : null;

  if (
    !sistemaOProyecto ||
    sistemaOProyecto.length > 200 ||
    !Number.isInteger(Number(cantidad)) ||
    Number(cantidad) <= 0 ||
    !Number.isFinite(valorOfertado) ||
    valorOfertado <= 0 ||
    valorOfertado > 10_000_000_000 ||
    mtr2 == null ||
    (tipoTrabajo === "produccion" && !LUGARES_FABRICACION.includes(lugarFabricacionRaw ?? ""))
  ) {
    return { ok: false, error: "Completa los campos obligatorios." };
  }
  // Un valor irreal para los metros indicados confunde a quienes se postulan y
  // daña la confianza en el mercado: se rechaza con una explicación clara.
  const minimo = minimoPorM2(tipoTrabajo, lugarFabricacionRaw);
  if (minimo && valorOfertado < valorMinimo(mtr2, minimo)) {
    return {
      ok: false,
      error: `Para ${mtr2} m² ${minimo.descripcion}, el valor de referencia mínimo es ${formatCOP(valorMinimo(mtr2, minimo))} (${formatCOP(minimo.porM2)} por m²). Revisa los metros cuadrados o el valor ofertado.`,
    };
  }
  if ((fechaInicio && !FECHA_ISO.test(fechaInicio)) || (fechaFin && !FECHA_ISO.test(fechaFin))) {
    return { ok: false, error: "Las fechas no son válidas." };
  }
  const nota = validarNotaAdicional(body?.notasAdicionales);
  if (!nota.ok) return { ok: false, error: nota.error };
  if (fechaInicio && fechaFin && fechaFin < fechaInicio) {
    return { ok: false, error: "La fecha de finalización no puede ser antes de la de inicio." };
  }

  return {
    ok: true,
    datos: { sistemaOProyecto, cantidad, valorOfertado, mtr2, lugarFabricacion, fechaInicio, fechaFin, requiereSeguridad, notasAdicionales: nota.valor },
  };
}
