import { test } from "node:test";
import assert from "node:assert/strict";
import { textoAvisoCalificacion, debeAvisarCierreSinComision } from "./avisosCierre";

test("cierre con comisión $0 avisa; con comisión no duplica; reintento no repite", () => {
  assert.equal(debeAvisarCierreSinComision(true, 0), true);
  assert.equal(debeAvisarCierreSinComision(true, 4800), false);
  assert.equal(debeAvisarCierreSinComision(false, 0), false);
});

test("aviso de calificación: singular/plural y pide calificar de vuelta", () => {
  assert.match(textoAvisoCalificacion(1, "X", false).titulo, /1 estrella$/);
  assert.match(textoAvisoCalificacion(5, "X", false).titulo, /5 estrellas$/);
  assert.match(textoAvisoCalificacion(5, "X", false).cuerpo, /califica tú también/);
  assert.doesNotMatch(textoAvisoCalificacion(5, "X", true).cuerpo, /califica tú también/);
});
