// Precio de lanzamiento (22-nov-2026): $12.000 como gancho para los primeros
// usuarios, luego sube a su precio normal de $20.000. Douglas extendió la
// promoción un mes más (5-dic-2026): sube el 22-ene-2027.
// Es una promoción de la plataforma completa por fecha, no un beneficio por
// usuario (a diferencia del periodo de gracia de comisión).
const FIN_PROMOCION = new Date("2027-01-22T00:00:00-05:00");
const VALOR_PROMOCION = 12000;
const VALOR_REGULAR = 20000;

export function valorUrgenteVigente(): number {
  return Date.now() < FIN_PROMOCION.getTime() ? VALOR_PROMOCION : VALOR_REGULAR;
}
