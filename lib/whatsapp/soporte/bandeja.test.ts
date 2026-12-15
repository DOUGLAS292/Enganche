import { test } from "node:test";
import assert from "node:assert/strict";
import {
  celularDesdeRuta,
  horasPausaHumana,
  pausaHumanaActiva,
  tiempoRestanteVentana,
  validarTextoRespuesta,
  ventanaAbierta,
} from "./bandeja";

const H = 60 * 60 * 1000;
const ahora = Date.UTC(2026, 11, 15, 12, 0);

test("ventana de 24 h de Meta", () => {
  assert.equal(ventanaAbierta(new Date(ahora - 23 * H), ahora), true);
  assert.equal(ventanaAbierta(new Date(ahora - 24 * H), ahora), false);
  assert.equal(ventanaAbierta(null, ahora), false);
  assert.equal(tiempoRestanteVentana(new Date(ahora - 19 * H), ahora), "5 h");
  assert.equal(tiempoRestanteVentana(new Date(ahora - 23.5 * H), ahora), "30 min");
  assert.equal(tiempoRestanteVentana(new Date(ahora - 25 * H), ahora), null);
});

test("pausa del asistente cuando contesta una persona", () => {
  assert.equal(horasPausaHumana({}), 12);
  assert.equal(horasPausaHumana({ SOPORTE_IA_PAUSA_HORAS: "4" }), 4);
  assert.equal(horasPausaHumana({ SOPORTE_IA_PAUSA_HORAS: "x" }), 12);
  assert.equal(pausaHumanaActiva(new Date(ahora - 11 * H), 12, ahora), true);
  assert.equal(pausaHumanaActiva(new Date(ahora - 13 * H), 12, ahora), false);
  assert.equal(pausaHumanaActiva(null, 12, ahora), false);
  assert.equal(pausaHumanaActiva(new Date(ahora - H), 0, ahora), false);
});

test("celular en la URL", () => {
  assert.equal(celularDesdeRuta("573001112233"), "+573001112233");
  assert.equal(celularDesdeRuta("%2B573001112233"), "+573001112233");
  assert.equal(celularDesdeRuta("123"), null);
});

test("texto de la respuesta", () => {
  assert.equal(validarTextoRespuesta("  hola  "), "hola");
  assert.equal(validarTextoRespuesta("   "), null);
  assert.equal(validarTextoRespuesta("a".repeat(4097)), null);
  assert.equal(validarTextoRespuesta(5), null);
});
