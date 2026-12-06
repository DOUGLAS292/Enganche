import { test } from "node:test";
import assert from "node:assert/strict";
import { ocultarContacto, TEXTO_OCULTO } from "./ocultarContacto";

test("oculta celulares, correos y enlaces de mensajería", () => {
  for (const t of [
    "llámame al 3181234567",
    "+57 318 123 4567",
    "318-123-4567",
    "escríbeme a juan@correo.com",
    "wa.me/573181234567",
    "https://t.me/alguien",
    "tres uno ocho uno dos tres cuatro cinco seis siete",
  ]) {
    const r = ocultarContacto(t);
    assert.equal(r.ocultado, true, t);
    assert.ok(r.texto.includes(TEXTO_OCULTO), t);
    assert.ok(!/\d{7}|@correo|wa\.me|t\.me/.test(r.texto), t);
  }
});

test("deja pasar precios, metros y el mapa de la obra", () => {
  for (const t of ["El valor es 12.000.000", "son 45 m2 a 15000", "https://maps.google.com/?q=3.4,-76.5", "hola, ¿cómo vas?"]) {
    const r = ocultarContacto(t);
    assert.equal(r.ocultado, false, t);
    assert.equal(r.texto, t);
  }
});
