// Reglas puras del asistente de soporte por WhatsApp (sin red ni base de
// datos), probadas en reglas.test.ts.

export const MODELO_SOPORTE = "claude-opus-5-5";
// WhatsApp acepta hasta 4096 caracteres en un mensaje de texto.
export const MAX_CARACTERES_WHATSAPP = 4096;
export const MAX_MENSAJES_HISTORIAL = 20;
export const MAX_RESPUESTAS_POR_DIA = 40;

export const RESPUESTA_SIN_TEXTO =
  "Hola, soy el asistente virtual de Enganche. Por ahora solo puedo leer mensajes de texto. ¿Me escribes tu pregunta?";
export const RESPUESTA_DE_RESPALDO =
  "Hola, soy el asistente virtual de Enganche. Le paso tu mensaje a una persona del equipo y te escribe por WhatsApp lo antes posible.";

// Formato que se le pide al modelo (salida estructurada).
export const FORMATO_RESPUESTA = {
  type: "json_schema" as const,
  schema: {
    type: "object",
    properties: {
      respuesta: { type: "string" },
      pasar_a_humano: { type: "boolean" },
      motivo: { type: "string" },
    },
    required: ["respuesta", "pasar_a_humano", "motivo"],
    additionalProperties: false,
  },
};

export type DecisionSoporte = { respuesta: string; pasarAHumano: boolean; motivo: string };

function digitos(celular: string): string {
  return celular.replace(/\D/g, "");
}

// El asistente solo contesta si SOPORTE_IA_ACTIVO = "1". Si además hay lista
// SOPORTE_IA_SOLO_PARA (celulares separados por coma), contesta solo a esos
// números: sirve para probarlo antes de abrirlo a todos.
export function soporteActivoPara(celular: string, env: Record<string, string | undefined>): boolean {
  if (env.SOPORTE_IA_ACTIVO?.trim() !== "1") return false;
  if (!env.ANTHROPIC_API_KEY?.trim()) return false;
  const lista = (env.SOPORTE_IA_SOLO_PARA ?? "")
    .split(",")
    .map((c) => digitos(c))
    .filter(Boolean);
  if (lista.length === 0) return true;
  const propio = digitos(celular);
  return lista.some((c) => propio === c || propio.endsWith(c) || c.endsWith(propio));
}

export function maxRespuestasPorDia(env: Record<string, string | undefined>): number {
  const n = Number(env.SOPORTE_IA_MAX_DIA);
  return Number.isInteger(n) && n > 0 ? n : MAX_RESPUESTAS_POR_DIA;
}

export type FilaHistorial = { rol: "usuario" | "asistente"; texto: string | null; en: Date };
export type TurnoModelo = { role: "user" | "assistant"; content: string };

// Convierte los mensajes guardados (entrantes y respuestas) en turnos para el
// modelo: en orden, sin vacíos, juntando mensajes seguidos del mismo lado
// (la API exige que se alternen) y empezando siempre por la persona.
export function armarTurnos(filas: FilaHistorial[], max = MAX_MENSAJES_HISTORIAL): TurnoModelo[] {
  const ordenadas = [...filas]
    .filter((f) => (f.texto ?? "").trim().length > 0)
    .sort((a, b) => a.en.getTime() - b.en.getTime())
    .slice(-max);

  const turnos: TurnoModelo[] = [];
  for (const f of ordenadas) {
    const role = f.rol === "usuario" ? "user" : "assistant";
    const texto = (f.texto ?? "").trim().slice(0, 4000);
    const ultimo = turnos[turnos.length - 1];
    if (ultimo && ultimo.role === role) ultimo.content += `\n${texto}`;
    else turnos.push({ role, content: texto });
  }
  while (turnos.length > 0 && turnos[0].role !== "user") turnos.shift();
  // La última palabra debe ser de la persona; si no, no hay nada que responder.
  if (turnos.length === 0 || turnos[turnos.length - 1].role !== "user") return [];
  return turnos;
}

// Lee la respuesta JSON del modelo. Si no se puede leer, devuelve null y el
// llamador pasa el caso a una persona con la respuesta de respaldo.
export function interpretarDecision(texto: string): DecisionSoporte | null {
  try {
    const datos = JSON.parse(texto) as { respuesta?: unknown; pasar_a_humano?: unknown; motivo?: unknown };
    if (typeof datos.respuesta !== "string" || typeof datos.pasar_a_humano !== "boolean") return null;
    const respuesta = recortarParaWhatsApp(datos.respuesta);
    if (!respuesta) return null;
    return {
      respuesta,
      pasarAHumano: datos.pasar_a_humano,
      motivo: typeof datos.motivo === "string" ? datos.motivo.trim().slice(0, 300) : "",
    };
  } catch {
    return null;
  }
}

export function recortarParaWhatsApp(texto: string): string {
  const limpio = texto.trim();
  if (limpio.length <= MAX_CARACTERES_WHATSAPP) return limpio;
  return `${limpio.slice(0, MAX_CARACTERES_WHATSAPP - 1).trimEnd()}…`;
}
