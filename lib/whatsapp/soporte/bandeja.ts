// Reglas puras de la bandeja de soporte del admin (sin red ni base de datos),
// probadas en bandeja.test.ts.

// Meta solo deja escribir texto libre dentro de las 24 h siguientes al último
// mensaje de la persona. Después hay que esperar a que ella escriba de nuevo.
export const VENTANA_META_MS = 24 * 60 * 60 * 1000;

// Cuando el admin contesta, el asistente deja de contestar esa conversación
// durante este tiempo (contado desde la última respuesta del admin).
export const PAUSA_HUMANA_HORAS = 12;

export function ventanaAbierta(ultimoEntrante: Date | null, ahora: number = Date.now()): boolean {
  if (!ultimoEntrante) return false;
  return ahora - ultimoEntrante.getTime() < VENTANA_META_MS;
}

// Cuánto falta para que se cierre la ventana, en texto corto ("5 h", "40 min").
export function tiempoRestanteVentana(ultimoEntrante: Date | null, ahora: number = Date.now()): string | null {
  if (!ventanaAbierta(ultimoEntrante, ahora) || !ultimoEntrante) return null;
  const restanteMin = Math.floor((ultimoEntrante.getTime() + VENTANA_META_MS - ahora) / 60000);
  if (restanteMin >= 60) return `${Math.floor(restanteMin / 60)} h`;
  return `${Math.max(restanteMin, 1)} min`;
}

export function horasPausaHumana(env: Record<string, string | undefined>): number {
  const n = Number(env.SOPORTE_IA_PAUSA_HORAS);
  return Number.isFinite(n) && n >= 0 ? n : PAUSA_HUMANA_HORAS;
}

export function pausaHumanaActiva(ultimaRespuestaHumana: Date | null, horas: number, ahora: number = Date.now()): boolean {
  if (!ultimaRespuestaHumana || horas <= 0) return false;
  return ahora - ultimaRespuestaHumana.getTime() < horas * 60 * 60 * 1000;
}

// El celular viaja en la URL solo con dígitos; en la base se guarda con "+".
export function celularDesdeRuta(segmento: string): string | null {
  const digitos = decodeURIComponent(segmento).replace(/\D/g, "");
  if (digitos.length < 8 || digitos.length > 15) return null;
  return `+${digitos}`;
}

export function validarTextoRespuesta(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const limpio = texto.trim();
  if (limpio.length < 1 || limpio.length > 4096) return null;
  return limpio;
}
