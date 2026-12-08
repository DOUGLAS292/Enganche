import test from "node:test";
import assert from "node:assert/strict";
import { MAX_NOTAS_ADICIONALES, validarNotaAdicional } from "./notasAdicionales";

const aceptadas = [
  "Los vidrios ya están cortados y están en la obra.",
  "Se produce en nuestra planta. Pago: 50% anticipo y 50% contra entrega.",
  "Hay andamio. Son 12 ventanas de 1,20 x 1,50 m² en el piso 3 y 4.",
  "Presupuesto aproximado $12.500.000, entrega en 15 días.",
  "Vidrio templado de 8 mm, 24 piezas.",
  "",
  "   ",
];

const rechazadas = [
  "llámame al 3181768397",
  "mi cel es 318 176 8397",
  "318-176-8397",
  "318 - 176 - 8397",
  "+57 318 176 83 97",
  "3.1.8.1.7.6.8.3.9.7",
  "tres uno ocho uno siete seis ocho tres nueve siete",
  "escríbeme a juan@gmail.com",
  "juan arroba gmail punto com",
  "juan (at) gmail",
  "wa.me/573181768397",
  "https://miweb.com",
  "www.miempresa.co",
  "miempresa.com/cotiza",
  "escríbeme por whatsapp",
  "mi instagram es @vidrios_juan",
  "３１８１７６８３９７",
  "3​1​8​1​7​6​8​3​9​7",
];

test("acepta notas normales y vacías", () => {
  for (const t of aceptadas) assert.equal(validarNotaAdicional(t).ok, true, t);
  assert.deepEqual(validarNotaAdicional(""), { ok: true, valor: null });
  assert.deepEqual(validarNotaAdicional(null), { ok: true, valor: null });
  assert.deepEqual(validarNotaAdicional(undefined), { ok: true, valor: null });
});

test("rechaza teléfonos, correos, enlaces y redes (incluidos trucos)", () => {
  for (const t of rechazadas) assert.equal(validarNotaAdicional(t).ok, false, t);
});

test("rechaza lo que no es texto", () => {
  for (const t of [123, {}, [], true]) assert.equal(validarNotaAdicional(t).ok, false);
});

test("límite de longitud", () => {
  assert.equal(validarNotaAdicional("a".repeat(MAX_NOTAS_ADICIONALES)).ok, true);
  assert.equal(validarNotaAdicional("a".repeat(MAX_NOTAS_ADICIONALES + 1)).ok, false);
  assert.equal(validarNotaAdicional("a".repeat(100_000)).ok, false);
});

test("limpia espacios, etiquetas y caracteres invisibles; conserva m²", () => {
  const r = validarNotaAdicional("  <script>alert(1)</script>  Son 5​ m²  \n\n\n\n  ok  ");
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.valor, "scriptalert(1)/script Son 5 m²\n\nok");
    assert.ok(!/[<>]/.test(r.valor ?? ""));
  }
});
