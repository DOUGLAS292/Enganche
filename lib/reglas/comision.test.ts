import { test } from "node:test";
import assert from "node:assert/strict";
import { textoEstadoComision } from "./comision";

test("comisión $0 no dice pendiente de pago", () => {
  assert.match(textoEstadoComision(0, "pendiente"), /Sin comisión/);
});

test("comisión con valor conserva el estado", () => {
  assert.equal(textoEstadoComision(4800, "pendiente"), "Pendiente de pago");
  assert.equal(textoEstadoComision(4800, "confirmada"), "Confirmada");
});

test("estado desconocido se muestra tal cual", () => {
  assert.equal(textoEstadoComision(100, "raro"), "raro");
});
