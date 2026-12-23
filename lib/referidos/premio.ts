// Reglas puras del programa de referidos (sin base de datos), para poder
// probarlas sueltas.

export type TipoPremio = "urgente" | "destacada";

// Premio que gana quien invita cuando ya publicó al menos una oferta de
// trabajo (producción o instalación) y un referido suyo completa su perfil
// con foto. Es UNO solo por usuario (decisión de Douglas, 15-dic-2026), así se
// registren varios colegas con su enlace; el tope lo garantiza la base de
// datos (migración 0049). Hoy solo existe la publicación urgente (avisa por WhatsApp a
// los cercanos y sale de primera en el feed por 48 horas). "destacada"
// queda previsto en la base de datos para cuando exista ese producto: para
// cambiar el premio basta con cambiar esta constante.
export const PREMIO_POR_REFERIDO: TipoPremio = "urgente";

// Solo cuentan para el premio las ofertas publicadas desde que arrancó la
// promoción (decisión de Douglas, 15-dic-2026: "solo cuenta de aquí en
// adelante la oferta nueva"). Las ofertas anteriores no cuentan.
export const INICIO_PROMOCION_REFERIDOS = "2026-12-15T00:00:00-05:00";

export const NOMBRE_PREMIO: Record<TipoPremio, { uno: string; varios: string }> = {
  urgente: { uno: "publicación urgente gratis", varios: "publicaciones urgentes gratis" },
  destacada: { uno: "publicación destacada gratis", varios: "publicaciones destacadas gratis" },
};

export function textoPremios(cantidad: number, tipo: TipoPremio = PREMIO_POR_REFERIDO): string {
  const nombre = NOMBRE_PREMIO[tipo];
  return `${cantidad} ${cantidad === 1 ? nombre.uno : nombre.varios}`;
}

// Sin 0/O ni 1/I/L para que nadie se equivoque al dictarlo o copiarlo.
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const LARGO_CODIGO = 7;

export function generarCodigoInvitacion(aleatorio: () => number = Math.random): string {
  let codigo = "";
  for (let i = 0; i < LARGO_CODIGO; i++) {
    codigo += ALFABETO[Math.floor(aleatorio() * ALFABETO.length)];
  }
  return codigo;
}

// Normaliza lo que llega en el enlace y descarta lo que no puede ser un
// código nuestro (evita consultas con basura).
export function normalizarCodigoInvitacion(valor: string | null | undefined): string | null {
  const limpio = String(valor ?? "").trim().toUpperCase();
  if (limpio.length !== LARGO_CODIGO) return null;
  for (const c of limpio) {
    if (!ALFABETO.includes(c)) return null;
  }
  return limpio;
}

export const URL_BASE = "https://enganchecolombia.com";

export function enlaceInvitacion(codigo: string): string {
  return `${URL_BASE}/i/${codigo}`;
}

// El mensaje lleva el enlace y también el código escrito: si el colega abre
// el enlace en el navegador de WhatsApp y se registra en otro (Chrome o la
// app instalada), el enlace no lo acompaña, pero el código lo puede escribir
// él mismo en el registro.
export function mensajeParaCompartir(codigo: string): string {
  return (
    "Te invito a Enganche, la aplicación para ventaneros creada por ventaneros: " +
    "ahí encuentras trabajos de fabricación e instalación de aluminio y vidrio cerca de ti. " +
    `Regístrate con mi enlace: ${enlaceInvitacion(codigo)} ` +
    `o escribe mi código ${codigo} al crear tu cuenta.`
  );
}
