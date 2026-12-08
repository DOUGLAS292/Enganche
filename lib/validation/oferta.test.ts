import test from "node:test";
import assert from "node:assert/strict";
import { validarCamposOferta } from "./oferta";

const base = { sistemaOProyecto: "Ventanas", cantidad: "3", mtr2: 10, valorOfertado: 5_000_000, lugarFabricacion: "instalaciones_ofertante" };

test("acepta una oferta válida y limpia la nota", () => {
  const r = validarCamposOferta({ ...base, notasAdicionales: "  Hay andamio  " }, "produccion");
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.datos.notasAdicionales, "Hay andamio");
});

test("instalación ignora lugarFabricacion", () => {
  const r = validarCamposOferta({ ...base, valorOfertado: 50_000_000 }, "instalacion");
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.datos.lugarFabricacion, null);
});

test("rechaza campos obligatorios vacíos o inválidos", () => {
  for (const cambio of [{ sistemaOProyecto: "" }, { cantidad: "0" }, { cantidad: "1.5" }, { mtr2: 0 }, { valorOfertado: -1 }, { valorOfertado: 1e11 }, { lugarFabricacion: "otro" }]) {
    assert.equal(validarCamposOferta({ ...base, ...cambio }, "produccion").ok, false, JSON.stringify(cambio));
  }
  assert.equal(validarCamposOferta(null, "produccion").ok, false);
});

test("rechaza un valor por debajo del mínimo por m²", () => {
  const r = validarCamposOferta({ ...base, valorOfertado: 1000 }, "instalacion");
  assert.equal(r.ok, false);
});

test("fechas: fin no puede ser antes de inicio y deben tener formato válido", () => {
  assert.equal(validarCamposOferta({ ...base, fechaInicio: "2026-12-10", fechaFin: "2026-12-01" }, "produccion").ok, false);
  assert.equal(validarCamposOferta({ ...base, fechaInicio: "10/12/2026" }, "produccion").ok, false);
  assert.equal(validarCamposOferta({ ...base, fechaInicio: "2026-12-01", fechaFin: "2026-12-01" }, "produccion").ok, true);
});

test("rechaza contacto en las notas", () => {
  assert.equal(validarCamposOferta({ ...base, notasAdicionales: "llámame 318 176 8397" }, "produccion").ok, false);
});
