import { ocultarContacto } from "@/lib/chat/ocultarContacto";

// "Notas adicionales" de una oferta: texto libre y opcional con el que quien
// publica amplía la información (ej: "los vidrios ya están cortados", "se
// produce en nuestra planta", "hay andamio en la obra", forma de pago).
//
// Regla de Enganche: los datos de contacto no se publican. Aquí se RECHAZAN
// (no se enmascaran) para que la persona reescriba la nota con sus palabras
// en vez de publicar una oferta con huecos que nadie entiende.
//
// Esta validación vive en un solo archivo y la usan el navegador (para avisar
// al instante) y el servidor (que es quien manda: el navegador se puede
// saltar). Es texto plano: nunca se interpreta como HTML.

export const MAX_NOTAS_ADICIONALES = 1000;

// Caracteres invisibles o de control que sirven para esconder texto o romper
// la detección de teléfonos (ancho cero, marcas de dirección, BOM, etc.).
// Se conservan el salto de línea (\n) y el espacio normal.
const INVISIBLES = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F­͏؜ᅟᅠ឴឵᠋-᠎​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ]/g;

// Nuestro texto se muestra como texto plano, pero se quitan < y > para que
// ninguna nota lleve etiquetas aunque algún día se muestre en otro lado
// (correo, notificación, exportación).
const ETIQUETAS = /[<>]/g;

const ENLACE = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|co|net|org|me|io|app|link|ly|gl|xyz|info|biz|edu|gov)\b)/i;
const CORREO_ESCRITO = /\b(?:arroba|at)\b|\(\s*at\s*\)|\[\s*at\s*\]|\bpunto\s+com\b/i;
const USUARIO_REDES = /(?:^|\s)@[a-z0-9._]{3,}/i;
const APPS = /\b(?:whats\s*app|wsp|wasap|guasap|telegram|instagram|facebook|messenger|signal)\b/i;
// Dígitos separados por espacios, puntos, guiones, paréntesis o similares.
const NUMERO_LARGO = /\+?\d(?:[\s.,\-_()*\/·•]{0,3}\d){6,}/g;
const PRECIO_CON_PUNTOS = /^\d{1,3}(?:[.,]\d{3})+$/;

export type ResultadoNota = { ok: true; valor: string | null } | { ok: false; error: string };

// Deja la nota lista para guardar: sin caracteres invisibles ni <>, con
// saltos de línea normales (máximo una línea en blanco seguida) y sin
// espacios sobrantes. Cadena vacía → null (la nota es opcional).
export function limpiarNota(entrada: unknown): string | null {
  if (typeof entrada !== "string") return null;
  const limpio = entrada
    .replace(/\r\n?/g, "\n")
    .replace(INVISIBLES, "")
    .replace(ETIQUETAS, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return limpio === "" ? null : limpio;
}

function contieneContacto(texto: string): boolean {
  // NFKC convierte dígitos y letras "raros" (anchos completos, ① , 𝟑) a su
  // forma normal para que no sirvan de truco. Solo se usa para DETECTAR; lo
  // que se guarda conserva el texto original (ej. "m²" no cambia).
  const normal = texto.normalize("NFKC");
  if (ENLACE.test(normal) || CORREO_ESCRITO.test(normal) || USUARIO_REDES.test(normal) || APPS.test(normal)) return true;
  if (ocultarContacto(normal).ocultado) return true;
  for (const m of normal.matchAll(NUMERO_LARGO)) {
    const digitos = m[0].replace(/\D/g, "");
    // Un valor en pesos como "12.500.000" no es un teléfono (hasta 8 dígitos).
    if (PRECIO_CON_PUNTOS.test(m[0].trim()) && digitos.length <= 8) continue;
    return true;
  }
  return false;
}

export function validarNotaAdicional(entrada: unknown): ResultadoNota {
  if (entrada == null) return { ok: true, valor: null };
  if (typeof entrada !== "string") return { ok: false, error: "Las notas adicionales deben ser texto." };
  // El límite se revisa antes de limpiar para no procesar textos gigantes.
  if (entrada.length > MAX_NOTAS_ADICIONALES * 4) {
    return { ok: false, error: `Las notas adicionales pueden tener máximo ${MAX_NOTAS_ADICIONALES} caracteres.` };
  }
  const valor = limpiarNota(entrada);
  if (valor === null) return { ok: true, valor: null };
  if ([...valor].length > MAX_NOTAS_ADICIONALES) {
    return { ok: false, error: `Las notas adicionales pueden tener máximo ${MAX_NOTAS_ADICIONALES} caracteres.` };
  }
  if (contieneContacto(valor)) {
    return {
      ok: false,
      error:
        "Las notas no pueden llevar teléfonos, correos, enlaces ni redes sociales. Enganche protege el contacto de todos: hablen por el chat de la oferta.",
    };
  }
  return { ok: true, valor };
}
