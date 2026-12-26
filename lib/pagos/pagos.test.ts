import { test } from "node:test";
import assert from "node:assert/strict";
import { comisionBloqueaCuenta } from "./bloqueo";
import { URGENTE_GRATIS_HASTA, solicitudUrgenteEsGratis, urgenteEsGratis, valorUrgenteVigente } from "./precioUrgente";
import { INSTRUCCIONES_SOPORTE } from "@/lib/whatsapp/soporte/conocimiento";

const DIA = 24 * 60 * 60 * 1000;

test("comisión: bloquea a los 7 días o si fue rechazada, no antes", () => {
  const ahora = Date.parse("2026-12-10T12:00:00Z");
  assert.equal(comisionBloqueaCuenta("pendiente", new Date(ahora - 6 * DIA), ahora), false);
  assert.equal(comisionBloqueaCuenta("pendiente", new Date(ahora - 7 * DIA), ahora), true);
  assert.equal(comisionBloqueaCuenta("rechazada", new Date(ahora), ahora), true);
});

test("Urgente: gratis hasta el 22-ene-2027 incluido (hora Colombia), luego $20.000", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-26T12:00:00Z") });
  assert.equal(urgenteEsGratis(), true);
  assert.equal(valorUrgenteVigente(), 0);
  t.mock.timers.setTime(Date.parse("2027-01-23T04:59:00Z")); // 23:59 del 22-ene en Colombia
  assert.equal(valorUrgenteVigente(), 0);
  t.mock.timers.setTime(Date.parse("2027-01-23T05:00:00Z")); // 00:00 del 23-ene
  assert.equal(urgenteEsGratis(), false);
  assert.equal(valorUrgenteVigente(), 20000);
});

test("Urgente: a una solicitud hecha en la promoción no se le cobra, aunque se apruebe después", () => {
  // Pendiente con precio, pedida justo antes de publicar el cambio.
  assert.equal(solicitudUrgenteEsGratis({ valor: "12000", creado_en: "2026-12-26T19:00:00Z" }), true);
  assert.equal(solicitudUrgenteEsGratis({ valor: 0, creado_en: "2027-01-22T20:00:00Z" }), true);
  // Con crédito de referidos (valor 0) después de la promoción.
  assert.equal(solicitudUrgenteEsGratis({ valor: "0", creado_en: "2027-02-10T12:00:00Z" }), true);
  assert.equal(solicitudUrgenteEsGratis({ valor: 20000, creado_en: "2027-02-10T12:00:00Z" }), false);
});

test("Urgente: la fecha que ve la gente y la que sabe el asistente de soporte son la misma", () => {
  assert.equal(URGENTE_GRATIS_HASTA, "22 de enero de 2027");
  assert.ok(INSTRUCCIONES_SOPORTE.includes(`Es gratis hasta el ${URGENTE_GRATIS_HASTA}`));
  assert.ok(INSTRUCCIONES_SOPORTE.includes("después vale $20.000"));
  assert.ok(!INSTRUCCIONES_SOPORTE.includes("12.000 hasta"));
});
