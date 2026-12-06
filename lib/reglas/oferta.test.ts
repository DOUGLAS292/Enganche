import { test } from "node:test";
import assert from "node:assert/strict";
import { esAutor, puedeEditarOferta, puedeReabrirOferta } from "./oferta";
import { puedeVerAdjuntos, puedeEditarAdjuntos } from "../storage/adjuntos";

const base = { autor_id: "autor", estado: "abierta", ganador_id: null as string | null };

test("esAutor: solo el dueño; una oferta inexistente no es de nadie", () => {
  assert.equal(esAutor(base, "autor"), true);
  assert.equal(esAutor(base, "otro"), false);
  assert.equal(esAutor(undefined, "autor"), false);
});

test("editar: solo el autor, abierta y sin elegido", () => {
  assert.equal(puedeEditarOferta(base, "autor"), true);
  assert.equal(puedeEditarOferta(base, "otro"), false);
  assert.equal(puedeEditarOferta({ ...base, ganador_id: "g" }, "autor"), false);
  for (const estado of ["en_proceso", "completada", "cancelada", "expirada"]) {
    assert.equal(puedeEditarOferta({ ...base, estado }, "autor"), false, estado);
  }
});

test("reabrir: solo el autor y solo en proceso", () => {
  const enProceso = { ...base, estado: "en_proceso", ganador_id: "g" };
  assert.equal(puedeReabrirOferta(enProceso, "autor"), true);
  assert.equal(puedeReabrirOferta(enProceso, "g"), false, "el elegido no puede reabrir");
  assert.equal(puedeReabrirOferta(enProceso, "otro"), false);
  for (const estado of ["abierta", "completada", "cancelada", "expirada"]) {
    assert.equal(puedeReabrirOferta({ ...base, estado }, "autor"), false, estado);
  }
});

test("adjuntos y notas: abiertas para todos; luego solo autor, elegido y admin", () => {
  assert.equal(puedeVerAdjuntos(base, "cualquiera", false), true);
  const cerrada = { ...base, estado: "en_proceso", ganador_id: "g" };
  assert.equal(puedeVerAdjuntos(cerrada, "cualquiera", false), false);
  assert.equal(puedeVerAdjuntos(cerrada, "autor", false), true);
  assert.equal(puedeVerAdjuntos(cerrada, "g", false), true);
  assert.equal(puedeVerAdjuntos(cerrada, "cualquiera", true), true);
  assert.equal(puedeEditarAdjuntos(base, "otro"), false);
  assert.equal(puedeEditarAdjuntos({ ...base, estado: "completada" }, "autor"), false);
});
