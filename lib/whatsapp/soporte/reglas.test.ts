import { test } from "node:test";
import assert from "node:assert/strict";
import { armarTurnos, interpretarDecision, maxRespuestasPorDia, recortarParaWhatsApp, soporteActivoPara } from "./reglas";

const CEL = "+573001112233";

test("apagado por defecto: sin interruptor o sin clave no contesta", () => {
  assert.equal(soporteActivoPara(CEL, {}), false);
  assert.equal(soporteActivoPara(CEL, { SOPORTE_IA_ACTIVO: "1" }), false);
  assert.equal(soporteActivoPara(CEL, { SOPORTE_IA_ACTIVO: "0", ANTHROPIC_API_KEY: "x" }), false);
  assert.equal(soporteActivoPara(CEL, { SOPORTE_IA_ACTIVO: "si", ANTHROPIC_API_KEY: "x" }), false);
});

test("encendido sin lista contesta a todos; con lista solo a esos números", () => {
  const base = { SOPORTE_IA_ACTIVO: "1", ANTHROPIC_API_KEY: "x" };
  assert.equal(soporteActivoPara(CEL, base), true);
  assert.equal(soporteActivoPara(CEL, { ...base, SOPORTE_IA_SOLO_PARA: "3001112233" }), true);
  assert.equal(soporteActivoPara(CEL, { ...base, SOPORTE_IA_SOLO_PARA: "+57 300 111 2233, 3109998877" }), true);
  assert.equal(soporteActivoPara(CEL, { ...base, SOPORTE_IA_SOLO_PARA: "3109998877" }), false);
});

test("límite diario configurable con respaldo", () => {
  assert.equal(maxRespuestasPorDia({}), 40);
  assert.equal(maxRespuestasPorDia({ SOPORTE_IA_MAX_DIA: "10" }), 10);
  assert.equal(maxRespuestasPorDia({ SOPORTE_IA_MAX_DIA: "-3" }), 40);
});

const t = (min: number) => new Date(Date.UTC(2026, 11, 15, 3, min));

test("arma turnos en orden, junta seguidos y empieza por la persona", () => {
  const turnos = armarTurnos([
    { rol: "usuario", texto: "y cuánto cobran?", en: t(3) },
    { rol: "asistente", texto: "Hola", en: t(0) },
    { rol: "usuario", texto: "hola", en: t(1) },
    { rol: "usuario", texto: "  ", en: t(2) },
    { rol: "asistente", texto: "Te cuento", en: t(2) },
  ]);
  assert.deepEqual(turnos, [
    { role: "user", content: "hola" },
    { role: "assistant", content: "Te cuento" },
    { role: "user", content: "y cuánto cobran?" },
  ]);
});

test("sin mensaje nuevo de la persona no hay nada que responder", () => {
  assert.deepEqual(armarTurnos([{ rol: "usuario", texto: "hola", en: t(0) }, { rol: "asistente", texto: "Hola", en: t(1) }]), []);
  assert.deepEqual(armarTurnos([]), []);
});

test("respeta el máximo de mensajes del historial", () => {
  const filas = Array.from({ length: 30 }, (_, i) => ({ rol: (i % 2 ? "asistente" : "usuario") as "usuario" | "asistente", texto: `m${i}`, en: t(i) }));
  filas.push({ rol: "usuario", texto: "último", en: t(40) });
  const turnos = armarTurnos(filas, 5);
  assert.equal(turnos[0].role, "user");
  assert.equal(turnos[turnos.length - 1].content.endsWith("último"), true);
  assert.ok(turnos.length <= 5);
});

test("lee la decisión del modelo y rechaza lo que no sirve", () => {
  assert.deepEqual(interpretarDecision('{"respuesta":" Hola ","pasar_a_humano":false,"motivo":""}'), {
    respuesta: "Hola",
    pasarAHumano: false,
    motivo: "",
  });
  assert.equal(interpretarDecision("no es json"), null);
  assert.equal(interpretarDecision('{"respuesta":"","pasar_a_humano":false,"motivo":""}'), null);
  assert.equal(interpretarDecision('{"respuesta":"Hola","pasar_a_humano":"no","motivo":""}'), null);
});

test("recorta al máximo de WhatsApp", () => {
  const largo = "a".repeat(5000);
  assert.equal(recortarParaWhatsApp(largo).length, 4096);
  assert.equal(recortarParaWhatsApp("corto"), "corto");
});
