// Oculta datos de contacto (celulares, correos, enlaces a otras apps de
// mensajes) que alguien escriba en el chat. Regla de Enganche: los números
// de los usuarios no se ven nunca en el chat — ni antes ni después de elegir.
//
// Límites conocidos: no hay forma de impedir que alguien dicte un número de
// maneras muy creativas; esto cubre lo común (dígitos con espacios, puntos o
// guiones, números escritos en letras, correos y enlaces de WhatsApp,
// Telegram, Instagram y Facebook). El enlace de Google Maps de la ubicación
// de la obra sí se permite.

export const TEXTO_OCULTO = "[dato de contacto oculto]";

const CORREO = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const ENLACE_CONTACTO =
  /(?:https?:\/\/)?(?:www\.)?(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|whatsapp\.com|t\.me|telegram\.me|instagram\.com|ig\.me|facebook\.com|fb\.com|m\.me|messenger\.com)[^\s]*/gi;
// 7 o más dígitos seguidos, con un solo separador (espacio, punto, guion o
// paréntesis) entre ellos, y un "+" opcional al inicio.
const NUMERO = /\+?\d(?:[\s.\-()]?\d){6,}/g;
const PRECIO_CON_PUNTOS = /^\d{1,3}(?:\.\d{3})+$/;
const PALABRAS_DIGITO = "cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve";
const NUMERO_EN_LETRAS = new RegExp(
  `\\b(?:${PALABRAS_DIGITO})(?:[\\s,.\\-]+(?:y\\s+)?(?:${PALABRAS_DIGITO})){6,}\\b`,
  "gi"
);

export function ocultarContacto(texto: string): { texto: string; ocultado: boolean } {
  let ocultado = false;
  const marcar = () => {
    ocultado = true;
    return TEXTO_OCULTO;
  };

  let resultado = texto.replace(ENLACE_CONTACTO, marcar).replace(CORREO, marcar);

  resultado = resultado.replace(NUMERO, (m) => {
    const digitos = m.replace(/\D/g, "");
    // Un valor en pesos como "12.000.000" no es un teléfono (hasta 8 dígitos).
    if (PRECIO_CON_PUNTOS.test(m.trim()) && digitos.length <= 8) return m;
    return marcar();
  });

  resultado = resultado.replace(NUMERO_EN_LETRAS, marcar);

  return { texto: resultado, ocultado };
}
