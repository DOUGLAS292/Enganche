import { test } from "node:test";
import assert from "node:assert/strict";
import { armarOfertasVenta, metrosCuadrados, sumarDias, valorAlMilHaciaArriba, type VentaParaOfertas } from "./ofertasVenta";
import { validarCamposOferta } from "../validation/oferta";

// Datos de ejemplo, inventados: este repositorio es público.
const venta: VentaParaOfertas = {
  referencia: "VENTA-0001",
  descripcion: "Ventanas y puertas ventanas en aluminio negro",
  nivelSistema: "especializada",
  productos: [
    { descripcion: "puerta ventana corrediza", cantidad: 1, anchoMm: 1540, altoMm: 2060 },
    { descripcion: "puertas ventanas", cantidad: 1, anchoMm: 1515, altoMm: 2115, detalle: "vidrio laminado gris 4+4" },
    { descripcion: "puerta ventana", cantidad: 1, anchoMm: 1500, altoMm: 2025 },
    { descripcion: "ventanas XO", cantidad: 2, anchoMm: 1500, altoMm: 1300 },
    { descripcion: "ventana OX", cantidad: 1, anchoMm: 1100, altoMm: 1285 },
    { descripcion: "fijo", cantidad: 1, anchoMm: 290, altoMm: 1290 },
    { descripcion: "ventana", cantidad: 1, anchoMm: 2000, altoMm: 1400 },
  ],
  fechaAnticipo: "2026-12-13",
  tarifaProduccionM2: 18_000,
  tarifaInstalacionM2: 22_000,
  ciudadTaller: "Cali",
  barrioTaller: "Centro",
  ciudadObra: "Cali",
  barrioObra: "Norte",
  nombreAutor: "Taller de prueba",
};

test("m² por vano, redondeado a un decimal", () => {
  assert.equal(metrosCuadrados(venta.productos), 17.9);
});

test("valor redondeado hacia arriba al mil, sin errores de coma flotante", () => {
  assert.equal(valorAlMilHaciaArriba(17.9, 18_000), 323_000);
  assert.equal(valorAlMilHaciaArriba(17.9, 22_000), 394_000);
  assert.equal(valorAlMilHaciaArriba(10, 18_000), 180_000, "un valor exacto no sube");
});

test("fechas: producción a 5 días del anticipo, 6 de trabajo; instalación al terminar", () => {
  assert.equal(sumarDias("2026-12-30", 5), "2027-01-04");
  const r = armarOfertasVenta(venta);
  assert.ok(r.ok);
  if (!r.ok) return;
  const [produccion, instalacion] = r.ofertas;
  assert.equal(produccion.fechaInicio, "2026-12-18");
  assert.equal(produccion.fechaFin, "2026-12-24");
  assert.equal(instalacion.fechaInicio, "2026-12-24");
  assert.equal(instalacion.fechaFin, null);
});

test("dos ofertas completas que pasan la misma validación de la pantalla", () => {
  const r = armarOfertasVenta(venta);
  assert.ok(r.ok);
  if (!r.ok) return;
  const [produccion, instalacion] = r.ofertas;
  assert.equal(produccion.tipoTrabajo, "produccion");
  assert.equal(produccion.lugarFabricacion, "instalaciones_ofertante");
  assert.equal(produccion.cantidad, "8");
  assert.equal(produccion.valorOfertado, 323_000);
  assert.equal(produccion.ciudad, "Cali");
  assert.equal(instalacion.tipoTrabajo, "instalacion");
  assert.equal(instalacion.valorOfertado, 394_000);
  assert.match(instalacion.notasAdicionales, /barrio Norte, Cali/);
  for (const oferta of r.ofertas) {
    const v = validarCamposOferta(oferta, oferta.tipoTrabajo);
    assert.ok(v.ok, v.ok ? "" : v.error);
    assert.ok(oferta.notasAdicionales.length <= 1000);
  }
});

test("rechaza ventas incompletas", () => {
  assert.equal(armarOfertasVenta({ ...venta, productos: [] }).ok, false);
  assert.equal(armarOfertasVenta({ ...venta, fechaAnticipo: "13/12/2026" }).ok, false);
  assert.equal(armarOfertasVenta({ ...venta, tarifaInstalacionM2: 0 }).ok, false);
  assert.equal(
    armarOfertasVenta({ ...venta, productos: [{ descripcion: "ventana", cantidad: 1.5, anchoMm: 1000, altoMm: 1000 }] }).ok,
    false
  );
});

test("una nota con un celular no pasa la validación", () => {
  const r = armarOfertasVenta({ ...venta, notaAdicional: "Escríbeme al 300 123 4567" });
  assert.ok(r.ok);
  if (!r.ok) return;
  const v = validarCamposOferta(r.ofertas[0], "produccion");
  assert.equal(v.ok, false);
});
