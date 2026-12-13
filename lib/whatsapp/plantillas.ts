// Catálogo de avisos por WhatsApp (plantillas "Utility" de Meta) y reglas
// puras para decidir si un aviso se puede enviar. Sin base de datos ni red:
// todo lo de aquí se prueba en plantillas.test.ts.
//
// Cada aviso se activa SOLO cuando su variable de entorno tiene el nombre de
// la plantilla aprobada en WhatsApp Manager. Sin la variable, el aviso no
// sale por WhatsApp (el push sigue igual que siempre).

export type ClaveAviso =
  | "postulantes_esperando"
  | "oferta_por_vencer"
  | "oferta_urgente_cerca"
  | "urgente_confirmado"
  | "comision_pendiente"
  | "comision_rechazada"
  | "solicitud_urgente"
  | "nueva_postulacion"
  | "fuiste_elegido"
  | "mensaje_nuevo";

export type DefinicionAviso = {
  // Variable de entorno con el nombre de la plantilla en Meta.
  variableEntorno: string;
  // Cuántas variables {{n}} tiene el cuerpo de la plantilla. Si no coincide
  // con lo que se manda, Meta rechaza el mensaje: se valida antes de enviar.
  variables: number;
  // "masivo" = el mismo aviso a muchas personas a la vez (oferta urgente
  // cerca). Solo puede usar parte del cupo diario, para que no se coma el
  // cupo de los avisos personales (postulaciones, elegido, mensajes).
  tipo: "personal" | "masivo";
};

export const AVISOS: Record<ClaveAviso, DefinicionAviso> = {
  postulantes_esperando: { variableEntorno: "WHATSAPP_AVISO_POSTULANTES_TEMPLATE", variables: 3, tipo: "personal" },
  oferta_por_vencer: { variableEntorno: "WHATSAPP_AVISO_EXPIRACION_TEMPLATE", variables: 2, tipo: "personal" },
  oferta_urgente_cerca: { variableEntorno: "WHATSAPP_AVISO_OFERTA_URGENTE_TEMPLATE", variables: 2, tipo: "masivo" },
  urgente_confirmado: { variableEntorno: "WHATSAPP_AVISO_URGENTE_CONFIRMADO_TEMPLATE", variables: 1, tipo: "personal" },
  comision_pendiente: { variableEntorno: "WHATSAPP_AVISO_COMISION_PENDIENTE_TEMPLATE", variables: 2, tipo: "personal" },
  comision_rechazada: { variableEntorno: "WHATSAPP_AVISO_COMISION_RECHAZADA_TEMPLATE", variables: 2, tipo: "personal" },
  solicitud_urgente: { variableEntorno: "WHATSAPP_AVISO_SOLICITUD_URGENTE_TEMPLATE", variables: 2, tipo: "personal" },
  nueva_postulacion: { variableEntorno: "WHATSAPP_AVISO_NUEVA_POSTULACION_TEMPLATE", variables: 1, tipo: "personal" },
  fuiste_elegido: { variableEntorno: "WHATSAPP_AVISO_FUISTE_ELEGIDO_TEMPLATE", variables: 1, tipo: "personal" },
  mensaje_nuevo: { variableEntorno: "WHATSAPP_AVISO_MENSAJE_NUEVO_TEMPLATE", variables: 0, tipo: "personal" },
};

// Idioma con el que se crearon las plantillas ("Spanish" en WhatsApp Manager).
export const IDIOMA_PLANTILLAS = "es";

// Meta permite 250 personas distintas por día en el nivel inicial. Se deja
// margen para no tocar el techo (pasarse baja la calidad del número).
export const LIMITE_DIARIO_POR_DEFECTO = 230;
// Los avisos masivos solo pueden usar esta fracción del cupo diario.
export const FRACCION_MASIVOS = 0.5;
// Máximo de avisos por WhatsApp a una misma persona en 24 horas.
export const MAXIMO_POR_PERSONA_24H = 6;

export function nombrePlantilla(aviso: ClaveAviso, env: Record<string, string | undefined>): string | null {
  const valor = env[AVISOS[aviso].variableEntorno]?.trim();
  if (!valor) return null;
  // Los nombres de plantilla de Meta solo llevan minúsculas, números y "_".
  return /^[a-z0-9_]{1,512}$/.test(valor) ? valor : null;
}

export function limiteDiario(env: Record<string, string | undefined>): number {
  const n = Number(env.WHATSAPP_LIMITE_DIARIO);
  if (Number.isInteger(n) && n > 0 && n <= 100000) return n;
  return LIMITE_DIARIO_POR_DEFECTO;
}

// Meta rechaza (error 132018) parámetros con saltos de línea, tabuladores o
// más de 4 espacios seguidos, y parámetros vacíos. Se limpian aquí.
export function limpiarParametro(texto: string): string {
  return texto
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {4,}/g, "   ")
    .trim()
    .slice(0, 200);
}

export function prepararParametros(aviso: ClaveAviso, parametros: string[]): string[] | null {
  if (parametros.length !== AVISOS[aviso].variables) return null;
  const limpios = parametros.map(limpiarParametro);
  if (limpios.some((p) => p.length === 0)) return null;
  return limpios;
}

// Celular de Colombia guardado como +57XXXXXXXXXX → "57XXXXXXXXXX" para Meta.
export function destinoMeta(celular: string): string | null {
  const digitos = celular.replace(/\D/g, "");
  if (/^573\d{9}$/.test(digitos)) return digitos;
  return null;
}

// Clave de "ya se envió": la misma clave nunca se envía dos veces. Con
// ventana, se permite repetir el aviso una vez por ventana (p. ej. un
// mensaje nuevo de chat avisa como máximo una vez cada 2 horas).
export function claveIdempotencia(partes: string[], ventanaMs?: number, ahora: number = Date.now()): string {
  const base = partes.join(":");
  if (!ventanaMs) return base;
  return `${base}:v${Math.floor(ahora / ventanaMs)}`;
}

// Solo se envía si Meta dice que la plantilla está APROBADA, es de
// categoría UTILITY y está en español. Si Meta la recategorizó a
// MARKETING (más cara y sujeta a reglas de publicidad), no se envía.
export function plantillaUsable(info: { status?: string; category?: string; language?: string } | null): boolean {
  if (!info) return false;
  return (
    info.status?.toUpperCase() === "APPROVED" &&
    info.category?.toUpperCase() === "UTILITY" &&
    info.language === IDIOMA_PLANTILLAS
  );
}

export type DecisionCupo = "ok" | "limite_diario" | "limite_masivo" | "limite_persona";

export function decidirCupo(opciones: {
  tipo: DefinicionAviso["tipo"];
  personasDistintas24h: number;
  personaYaContactada24h: boolean;
  enviosAEstaPersona24h: number;
  limite: number;
}): DecisionCupo {
  if (opciones.enviosAEstaPersona24h >= MAXIMO_POR_PERSONA_24H) return "limite_persona";
  // Escribirle otra vez a alguien que ya recibió un aviso hoy no gasta cupo nuevo.
  if (opciones.personaYaContactada24h) return "ok";
  if (opciones.personasDistintas24h >= opciones.limite) return "limite_diario";
  if (opciones.tipo === "masivo" && opciones.personasDistintas24h >= Math.floor(opciones.limite * FRACCION_MASIVOS)) {
    return "limite_masivo";
  }
  return "ok";
}

// Errores de Meta que significan "esta plantilla no se puede usar ahora":
// no existe, pausada, desactivada o con parámetros que no coinciden.
// Se deja de intentar con ella por un rato en vez de fallar en cada aviso.
const ERRORES_PLANTILLA = new Set([132000, 132001, 132005, 132007, 132012, 132015, 132016]);

export function errorBloqueaPlantilla(codigo: number | undefined): boolean {
  return codigo !== undefined && ERRORES_PLANTILLA.has(codigo);
}
