// El Urgente es GRATIS para todos mientras arranca la plataforma (decisión de
// Douglas, 26-dic-2026: nadie estaba pagando los $12.000 y él lo aprueba a mano
// desde el panel). Después vuelve a su precio normal, con link de pago.
//
// Para alargar o acortar la promoción se cambia SOLO esta fecha: las pantallas,
// la web de inicio y el asistente de soporte la leen de aquí.
const ULTIMO_DIA_GRATIS = "2027-01-22"; // incluido, hora de Colombia
export const VALOR_URGENTE_REGULAR = 20000;

const DIA_MS = 24 * 60 * 60 * 1000;
const FIN_GRATIS = Date.parse(`${ULTIMO_DIA_GRATIS}T00:00:00-05:00`) + DIA_MS;

// "22 de enero de 2027", para los textos que ve la gente.
export const URGENTE_GRATIS_HASTA = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
}).format(new Date(`${ULTIMO_DIA_GRATIS}T12:00:00Z`));

export function urgenteEsGratis(ahora: number = Date.now()): boolean {
  return ahora < FIN_GRATIS;
}

export function valorUrgenteVigente(ahora: number = Date.now()): number {
  return urgenteEsGratis(ahora) ? 0 : VALOR_URGENTE_REGULAR;
}

// ¿A esta solicitud no se le cobra nada? Cuenta la fecha en que se pidió: si la
// promoción se acaba mientras espera aprobación, sigue siendo gratis. También
// cubre las que quedaron pendientes con precio justo antes de este cambio.
// (valor llega como texto desde la base de datos: por eso el Number).
export function solicitudUrgenteEsGratis(solicitud: { valor: number | string; creado_en: string | Date }): boolean {
  return Number(solicitud.valor) === 0 || urgenteEsGratis(new Date(solicitud.creado_en).getTime());
}
