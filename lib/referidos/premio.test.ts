import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LARGO_CODIGO,
  enlaceInvitacion,
  generarCodigoInvitacion,
  mensajeParaCompartir,
  normalizarCodigoInvitacion,
  textoPremios,
} from "./premio";

test("referidos: el código tiene el largo fijo y no usa letras confusas", () => {
  for (let i = 0; i < 200; i++) {
    const codigo = generarCodigoInvitacion();
    assert.equal(codigo.length, LARGO_CODIGO);
    assert.doesNotMatch(codigo, /[01OIL]/);
    assert.equal(normalizarCodigoInvitacion(codigo), codigo);
  }
});

test("referidos: acepta el código en minúsculas o con espacios y rechaza basura", () => {
  assert.equal(normalizarCodigoInvitacion("  abcd234 "), "ABCD234");
  assert.equal(normalizarCodigoInvitacion("ABC"), null);
  assert.equal(normalizarCodigoInvitacion("ABCD10O"), null);
  assert.equal(normalizarCodigoInvitacion("abcd23'"), null);
  assert.equal(normalizarCodigoInvitacion(null), null);
});

test("referidos: enlace y mensaje para compartir llevan el código", () => {
  assert.equal(enlaceInvitacion("ABCD234"), "https://enganchecolombia.com/i/ABCD234");
  assert.match(mensajeParaCompartir("ABCD234"), /enganchecolombia\.com\/i\/ABCD234/);
  assert.match(mensajeParaCompartir("ABCD234"), /escribe mi código ABCD234/);
});

test("referidos: texto del premio en singular y plural", () => {
  assert.equal(textoPremios(1, "urgente"), "1 publicación urgente gratis");
  assert.equal(textoPremios(3, "urgente"), "3 publicaciones urgentes gratis");
  assert.equal(textoPremios(2, "destacada"), "2 publicaciones destacadas gratis");
});
