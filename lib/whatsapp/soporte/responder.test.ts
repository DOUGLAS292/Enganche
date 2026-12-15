import { test } from "node:test";
import assert from "node:assert/strict";
import { responderMensajeSoporte, type DependenciasSoporte, type MensajeSoporte } from "./responder";
import type { DecisionSoporte } from "./reglas";

const MSG: MensajeSoporte = { wamid: "wamid.1", celular: "+573001112233", nombre: "Ana", tipo: "text", texto: "¿Cuánto cobran?" };
const ENV = {
  SOPORTE_IA_ACTIVO: "1",
  ANTHROPIC_API_KEY: "clave-de-prueba",
  WHATSAPP_ACCESS_TOKEN: "token",
  WHATSAPP_PHONE_NUMBER_ID: "123",
};

type Registro = { sql: string[]; enviados: { to: string; body: string }[]; alertas: string[]; modelo: number };

function armar(opciones: {
  env?: Record<string, string | undefined>;
  ultimoWamid?: string;
  yaRespondido?: number;
  limite?: boolean;
  decision?: DecisionSoporte | null;
  metaOk?: boolean;
}) {
  const r: Registro = { sql: [], enviados: [], alertas: [], modelo: 0 };
  const deps: DependenciasSoporte = {
    env: opciones.env ?? ENV,
    esperar: async () => {},
    query: async <T,>(sql: string) => {
      r.sql.push(sql);
      if (sql.includes("order by recibido_en desc")) return { rows: [{ wamid: opciones.ultimoWamid ?? MSG.wamid }] as T[] };
      if (sql.includes("count(*) as n")) return { rows: [{ n: String(opciones.yaRespondido ?? 0) }] as T[] };
      if (sql.includes("union all")) {
        return { rows: [{ rol: "usuario", texto: MSG.texto, en: new Date().toISOString() }] as T[] };
      }
      return { rows: [] as T[] };
    },
    fetch: (async (_url: string, init: RequestInit) => {
      const cuerpo = JSON.parse(String(init.body)) as { to: string; text: { body: string } };
      r.enviados.push({ to: cuerpo.to, body: cuerpo.text.body });
      return new Response(JSON.stringify(opciones.metaOk === false ? { error: { code: 131047 } } : { messages: [{ id: "wamid.salida" }] }), {
        status: opciones.metaOk === false ? 400 : 200,
      });
    }) as typeof fetch,
    pedirAlModelo: async () => {
      r.modelo++;
      return opciones.decision === undefined ? { respuesta: "La comisión es del 3%.", pasarAHumano: false, motivo: "" } : opciones.decision;
    },
    alertarAdmins: async (tipo) => {
      r.alertas.push(tipo);
    },
    excedioLimite: async () => Boolean(opciones.limite),
    registrarIntento: async () => {},
  };
  return { deps, r };
}

test("apagado: no hace nada", async () => {
  const { deps, r } = armar({ env: {} });
  assert.equal(await responderMensajeSoporte(MSG, deps), "apagado");
  assert.equal(r.sql.length, 0);
  assert.equal(r.enviados.length, 0);
});

test("contesta con el modelo y guarda la respuesta", async () => {
  const { deps, r } = armar({});
  assert.equal(await responderMensajeSoporte(MSG, deps), "respondido");
  assert.equal(r.modelo, 1);
  assert.deepEqual(r.enviados, [{ to: "573001112233", body: "La comisión es del 3%." }]);
  assert.ok(r.sql.some((s) => s.includes("insert into whatsapp_soporte_respuestas")));
  assert.equal(r.alertas.length, 0);
});

test("si llegó otro mensaje después, deja que conteste el último", async () => {
  const { deps, r } = armar({ ultimoWamid: "wamid.2" });
  assert.equal(await responderMensajeSoporte(MSG, deps), "agrupado");
  assert.equal(r.enviados.length, 0);
});

test("no contesta dos veces el mismo mensaje", async () => {
  const { deps } = armar({ yaRespondido: 1 });
  assert.equal(await responderMensajeSoporte(MSG, deps), "ya_respondido");
});

test("límite diario: avisa al admin y no llama al modelo", async () => {
  const { deps, r } = armar({ limite: true });
  assert.equal(await responderMensajeSoporte(MSG, deps), "limite_diario");
  assert.equal(r.modelo, 0);
  assert.equal(r.alertas.length, 1);
});

test("pasa a una persona: responde, avisa al admin y al celular de aviso", async () => {
  const { deps, r } = armar({
    env: { ...ENV, SOPORTE_AVISO_CELULAR: "+57 310 000 0000" },
    decision: { respuesta: "Le paso tu caso a una persona del equipo.", pasarAHumano: true, motivo: "Cobro que no reconoce" },
  });
  assert.equal(await responderMensajeSoporte(MSG, deps), "pasado_a_humano");
  assert.equal(r.alertas.length, 1);
  assert.equal(r.enviados.length, 2);
  assert.equal(r.enviados[1].to, "573100000000");
  assert.match(r.enviados[1].body, /Cobro que no reconoce/);
});

test("si el modelo falla, manda la respuesta de respaldo y pasa a una persona", async () => {
  const { deps, r } = armar({ decision: null });
  assert.equal(await responderMensajeSoporte(MSG, deps), "pasado_a_humano");
  assert.match(r.enviados[0].body, /persona del equipo/);
});

test("mensaje sin texto (audio, foto): respuesta fija sin llamar al modelo", async () => {
  const { deps, r } = armar({});
  assert.equal(await responderMensajeSoporte({ ...MSG, tipo: "audio", texto: null }, deps), "respondido");
  assert.equal(r.modelo, 0);
  assert.match(r.enviados[0].body, /solo puedo leer mensajes de texto/);
});

test("si Meta rechaza el envío no guarda nada", async () => {
  const { deps, r } = armar({ metaOk: false });
  assert.equal(await responderMensajeSoporte(MSG, deps), "fallo_envio");
  assert.ok(!r.sql.some((s) => s.includes("insert into whatsapp_soporte_respuestas")));
});
