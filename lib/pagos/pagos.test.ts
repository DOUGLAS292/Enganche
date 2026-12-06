import { test } from "node:test";
import assert from "node:assert/strict";
import { comisionBloqueaCuenta } from "./bloqueo";
import { valorUrgenteVigente } from "./precioUrgente";

const DIA = 24 * 60 * 60 * 1000;

test("comisión: bloquea a los 7 días o si fue rechazada, no antes", () => {
  const ahora = Date.parse("2026-12-10T12:00:00Z");
  assert.equal(comisionBloqueaCuenta("pendiente", new Date(ahora - 6 * DIA), ahora), false);
  assert.equal(comisionBloqueaCuenta("pendiente", new Date(ahora - 7 * DIA), ahora), true);
  assert.equal(comisionBloqueaCuenta("rechazada", new Date(ahora), ahora), true);
});

test("Urgente: $12.000 hasta el 22-ene-2027 (hora Colombia), luego $20.000", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-06T12:00:00Z") });
  assert.equal(valorUrgenteVigente(), 12000);
  t.mock.timers.setTime(Date.parse("2027-01-22T04:59:00Z")); // 23:59 del 21-ene en Colombia
  assert.equal(valorUrgenteVigente(), 12000);
  t.mock.timers.setTime(Date.parse("2027-01-22T05:00:00Z")); // 00:00 del 22-ene
  assert.equal(valorUrgenteVigente(), 20000);
});
