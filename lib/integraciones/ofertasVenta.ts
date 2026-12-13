// Arma las dos ofertas de una venta (producción e instalación) a partir de
// los productos de la orden de fabricación. Función pura, sin base de
// datos: la usan el endpoint POST /api/integraciones/ventas y sus pruebas.
//
// Reglas (definidas por el dueño del producto):
// - m² = suma de ancho x alto de vano de cada producto x su cantidad,
//   redondeada a un decimal (igual que el campo m² de la pantalla).
// - Valor = m² x tarifa por m², redondeado HACIA ARRIBA al mil (la pantalla
//   solo acepta miles y así quien trabaja no pierde).
// - Producción en el taller del autor: empieza N días después del anticipo
//   (los días de compra de material) y dura los días de producción.
// - Instalación: empieza el día en que termina la producción.
// Las tarifas, fechas y datos de la obra llegan en cada llamada: este
// repositorio es público y aquí no van cifras ni datos de ninguna empresa.

export type ProductoVenta = {
  descripcion: string; // ej. "puerta ventana S-80"
  cantidad: number;
  anchoMm: number;
  altoMm: number;
  detalle?: string; // ej. "vidrio laminado gris 4+4"
};

export type VentaParaOfertas = {
  referencia: string; // identificador de la venta (ej. número de cotización)
  descripcion: string; // título corto de la oferta
  nivelSistema: "tradicional" | "superior" | "especializada";
  productos: ProductoVenta[];
  fechaAnticipo: string; // YYYY-MM-DD
  diasCompraMaterial?: number; // por defecto 5
  diasProduccion?: number; // por defecto 6
  tarifaProduccionM2: number;
  tarifaInstalacionM2: number;
  ciudadTaller: string;
  barrioTaller?: string;
  ciudadObra: string;
  barrioObra?: string;
  nombreAutor?: string; // cómo se presenta el autor en las notas
  notaAdicional?: string; // una línea extra para las dos ofertas
  requiereSeguridad?: boolean;
};

export type OfertaArmada = {
  tipoTrabajo: "produccion" | "instalacion";
  nivelSistema: string;
  lugarFabricacion?: "instalaciones_ofertante";
  sistemaOProyecto: string;
  cantidad: string;
  mtr2: number;
  valorOfertado: number;
  fechaInicio: string;
  fechaFin: string | null;
  ciudad: string;
  requiereSeguridad: boolean;
  notasAdicionales: string;
};

export type ResultadoArmado = { ok: true; ofertas: [OfertaArmada, OfertaArmada] } | { ok: false; error: string };

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

export function sumarDias(fechaIso: string, dias: number): string {
  const [a, m, d] = fechaIso.split("-").map(Number);
  const fecha = new Date(Date.UTC(a, m - 1, d + dias));
  return fecha.toISOString().slice(0, 10);
}

export function metrosCuadrados(productos: ProductoVenta[]): number {
  const total = productos.reduce((acc, p) => acc + (p.anchoMm / 1000) * (p.altoMm / 1000) * p.cantidad, 0);
  return Math.round(total * 10) / 10;
}

export function valorAlMilHaciaArriba(mtr2: number, tarifaM2: number): number {
  // Se redondea primero el producto a pesos para no sumar un mil por un
  // error de coma flotante (17,9 x 18.000 = 322.199,99…).
  return Math.ceil(Math.round(mtr2 * tarifaM2) / 1000) * 1000;
}

function formatoMiles(valor: number): string {
  return valor.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function formatoM2(mtr2: number): string {
  return mtr2.toFixed(1).replace(".", ",");
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function fechaEnLetras(fechaIso: string): string {
  const [, m, d] = fechaIso.split("-").map(Number);
  return `${d} de ${MESES[m - 1]}`;
}

function lineaProducto(p: ProductoVenta): string {
  const base = `- ${p.cantidad} ${p.descripcion} de ${p.anchoMm} x ${p.altoMm}`;
  return p.detalle ? `${base}, ${p.detalle}` : base;
}

export function armarOfertasVenta(venta: VentaParaOfertas): ResultadoArmado {
  const productos = Array.isArray(venta?.productos) ? venta.productos : [];
  if (
    !venta?.referencia?.trim() ||
    !venta.descripcion?.trim() ||
    !["tradicional", "superior", "especializada"].includes(venta.nivelSistema) ||
    productos.length === 0 ||
    !FECHA_ISO.test(venta.fechaAnticipo ?? "") ||
    !venta.ciudadTaller?.trim() ||
    !venta.ciudadObra?.trim() ||
    !(venta.tarifaProduccionM2 > 0) ||
    !(venta.tarifaInstalacionM2 > 0)
  ) {
    return { ok: false, error: "Faltan datos de la venta: referencia, descripción, nivel, productos, fecha de anticipo, ciudades o tarifas." };
  }
  for (const p of productos) {
    if (!p?.descripcion?.trim() || !Number.isInteger(p.cantidad) || p.cantidad <= 0 || !(p.anchoMm > 0) || !(p.altoMm > 0)) {
      return { ok: false, error: "Cada producto necesita descripción, cantidad entera y ancho y alto en milímetros." };
    }
  }

  const diasCompra = venta.diasCompraMaterial ?? 5;
  const diasProduccion = venta.diasProduccion ?? 6;
  const cantidad = productos.reduce((acc, p) => acc + p.cantidad, 0);
  const mtr2 = metrosCuadrados(productos);
  const inicioProduccion = sumarDias(venta.fechaAnticipo, diasCompra);
  const finProduccion = sumarDias(inicioProduccion, diasProduccion);
  const autor = venta.nombreAutor?.trim() || "nuestra empresa";
  const lista = [`${cantidad} productos:`, ...productos.map(lineaProducto)].join("\n");
  const extra = venta.notaAdicional?.trim() ? `\n\n${venta.notaAdicional.trim()}` : "";
  const cierre = "Las preguntas se responden por el chat de esta oferta.";
  const lugarTaller = [venta.barrioTaller?.trim() ? `barrio ${venta.barrioTaller.trim()}` : "", venta.ciudadTaller.trim()]
    .filter(Boolean)
    .join(", ");
  const lugarObra = [venta.barrioObra?.trim() ? `barrio ${venta.barrioObra.trim()}` : "", venta.ciudadObra.trim()]
    .filter(Boolean)
    .join(", ");

  const valorProduccion = valorAlMilHaciaArriba(mtr2, venta.tarifaProduccionM2);
  const valorInstalacion = valorAlMilHaciaArriba(mtr2, venta.tarifaInstalacionM2);

  const produccion: OfertaArmada = {
    tipoTrabajo: "produccion",
    nivelSistema: venta.nivelSistema,
    lugarFabricacion: "instalaciones_ofertante",
    sistemaOProyecto: venta.descripcion.trim(),
    cantidad: String(cantidad),
    mtr2,
    valorOfertado: valorProduccion,
    fechaInicio: inicioProduccion,
    fechaFin: finProduccion,
    ciudad: venta.ciudadTaller.trim(),
    requiereSeguridad: Boolean(venta.requiereSeguridad),
    notasAdicionales: [
      `Obra vendida por ${autor} (referencia ${venta.referencia.trim()}). Se produce en nuestro taller propio, ${lugarTaller}: ponemos planta, equipos y material; tú pones la mano de obra.`,
      lista,
      `Entregamos la orden de fabricación con despiece y plan de corte. Inicio el ${fechaEnLetras(inicioProduccion)} y entrega el ${fechaEnLetras(finProduccion)}.`,
      `Pago de mano de obra: ${formatoMiles(venta.tarifaProduccionM2)} por m², sobre ${formatoM2(mtr2)} m².${extra}`,
      cierre,
    ].join("\n\n"),
  };

  const instalacion: OfertaArmada = {
    tipoTrabajo: "instalacion",
    nivelSistema: venta.nivelSistema,
    sistemaOProyecto: `Instalación de ${venta.descripcion.trim().charAt(0).toLowerCase()}${venta.descripcion.trim().slice(1)}`.slice(0, 200),
    cantidad: String(cantidad),
    mtr2,
    valorOfertado: valorInstalacion,
    fechaInicio: finProduccion,
    fechaFin: null,
    ciudad: venta.ciudadObra.trim(),
    requiereSeguridad: Boolean(venta.requiereSeguridad),
    notasAdicionales: [
      `Instalación en obra de ${autor} (referencia ${venta.referencia.trim()}), en ${lugarObra}. Los productos salen fabricados y listos de nuestro taller.`,
      lista,
      `Se instala después de la producción, desde el ${fechaEnLetras(finProduccion)}.`,
      `Pago de mano de obra: ${formatoMiles(venta.tarifaInstalacionM2)} por m², sobre ${formatoM2(mtr2)} m².${extra}`,
      cierre,
    ].join("\n\n"),
  };

  return { ok: true, ofertas: [produccion, instalacion] };
}
