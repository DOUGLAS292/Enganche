// Celulares que solo pueden recibir SMS (p. ej. el número de la API de WhatsApp de
// Enganche: un WhatsApp a ese número cae en la API y no en un teléfono). Se
// configuran en OTP_SOLO_SMS (separados por coma); el repo es público, así que
// los números nunca van en el código.
export function soloRecibeSms(celular: string): boolean {
  const digitos = celular.replace(/\D/g, "").slice(-10);
  if (digitos.length !== 10) return false;
  return (process.env.OTP_SOLO_SMS ?? "")
    .split(",")
    .map((n) => n.replace(/\D/g, "").slice(-10))
    .some((n) => n.length === 10 && n === digitos);
}
