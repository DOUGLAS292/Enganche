// Una comisión pendiente bloquea la cuenta si fue rechazada, o si pasaron 7 días
// desde que se creó sin confirmarse. Función pura (recibe "ahora") para poder
// probarla y para que las pantallas no llamen a Date.now() al renderizar.
export const DIAS_PARA_BLOQUEO = 7;

export function comisionBloqueaCuenta(
  estado: string,
  creadoEn: string | Date,
  ahora: number = Date.now()
): boolean {
  if (estado === "rechazada") return true;
  return ahora - new Date(creadoEn).getTime() >= DIAS_PARA_BLOQUEO * 24 * 60 * 60 * 1000;
}
