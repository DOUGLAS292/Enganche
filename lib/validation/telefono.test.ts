import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizarCelularCO } from "./telefono";

test("normaliza celulares colombianos a E.164", () => {
  assert.equal(normalizarCelularCO("318 123 4567"), "+573181234567");
  assert.equal(normalizarCelularCO("+57 318-123-4567"), "+573181234567");
  assert.equal(normalizarCelularCO("573181234567"), "+573181234567");
});

test("rechaza números que no son celular colombiano", () => {
  for (const t of ["", "2181234567", "31812345", "31812345678901", "abc"]) {
    assert.equal(normalizarCelularCO(t), null, t);
  }
});
