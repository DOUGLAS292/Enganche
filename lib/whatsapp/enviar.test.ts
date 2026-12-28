import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { _limpiarCacheParaPruebas, avisoWhatsAppDisponible, enviarAvisoWhatsApp, type Dependencias } from "./enviar";

// Base de datos y Meta simuladas: nada sale a la red.
type Envio = { clave: string; celular: string; estado: string; codigo?: string };

function escenario(opciones: {
  env?: Record<string, string | undefined>;
  usuario?: { celular: string; whatsapp_avisos: boolean } | null;
  plantilla?: { name: string; status: string; category: string; language: string } | null;
  respuestaEnvio?: { ok: boolean; cuerpo: unknown } | "red";
  envios?: Envio[];
  fallaTabla?: boolean;
}) {
  const envios: Envio[] = opciones.envios ?? [];
  const llamadasMeta: { url: string; body?: unknown }[] = [];
  const env = {
    WHATSAPP_ACCESS_TOKEN: "token-de-prueba",
    WHATSAPP_PHONE_NUMBER_ID: "telefono-prueba",
    WHATSAPP_BUSINESS_ACCOUNT_ID: "cuenta-prueba",
    WHATSAPP_AVISO_NUEVA_POSTULACION_TEMPLATE: "enganche_nueva_postulacion",
    WHATSAPP_AVISO_OFERTA_URGENTE_TEMPLATE: "enganche_oferta_urgente_cerca",
    ...opciones.env,
  };
  const usuario = opciones.usuario === undefined ? { celular: "+573001112233", whatsapp_avisos: true } : opciones.usuario;
  const plantilla =
    opciones.plantilla === undefined
      ? { name: env.WHATSAPP_AVISO_NUEVA_POSTULACION_TEMPLATE ?? "", status: "APPROVED", category: "UTILITY", language: "es" }
      : opciones.plantilla;

  const deps: Dependencias = {
    env,
    ahora: () => 1_000_000,
    query: async <T,>(sql: string, params: unknown[] = []) => {
      if (sql.includes("from usuarios")) return { rows: (usuario ? [usuario] : []) as T[] };
      if (opciones.fallaTabla && sql.includes("whatsapp_envios")) throw new Error('relation "whatsapp_envios" does not exist');
      if (sql.includes("count(distinct celular)")) {
        const vivos = envios.filter((e) => e.estado !== "fallido");
        const cel = params[0];
        return {
          rows: [
            {
              personas: String(new Set(vivos.map((e) => e.celular)).size),
              ya_contactada: vivos.some((e) => e.celular === cel),
              a_esta_persona: String(vivos.filter((e) => e.celular === cel).length),
            },
          ] as T[],
        };
      }
      if (sql.startsWith("insert into whatsapp_envios")) {
        const [clave, , , celular] = params as string[];
        if (envios.some((e) => e.clave === clave)) return { rows: [] };
        envios.push({ clave, celular, estado: "reservado" });
        return { rows: [{ id: String(envios.length - 1) }] as T[] };
      }
      if (sql.startsWith("update whatsapp_envios")) {
        const e = envios[Number(params[0])];
        e.estado = sql.includes("'enviado'") ? "enviado" : "fallido";
        if (!sql.includes("'enviado'")) e.codigo = String(params[1]);
        return { rows: [] };
      }
      throw new Error(`SQL inesperado: ${sql}`);
    },
    fetch: (async (url: string, init?: RequestInit) => {
      llamadasMeta.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.includes("/message_templates")) {
        return new Response(JSON.stringify({ data: plantilla ? [plantilla] : [] }), { status: 200 });
      }
      const r = opciones.respuestaEnvio ?? { ok: true, cuerpo: { messages: [{ id: "wamid.prueba" }] } };
      if (r === "red") throw new Error("timeout");
      return new Response(JSON.stringify(r.cuerpo), { status: r.ok ? 200 : 400 });
    }) as typeof fetch,
  };
  return { deps, envios, llamadasMeta };
}

const peticion = {
  aviso: "nueva_postulacion" as const,
  usuarioId: "usuario-1",
  parametros: ["Ventanas corredizas"],
  clave: ["pub-1"],
};

beforeEach(() => _limpiarCacheParaPruebas());

test("envía con la plantilla, idioma es y los parámetros en orden", async () => {
  const { deps, envios, llamadasMeta } = escenario({});
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "enviado");
  const envio = llamadasMeta.find((l) => l.url.endsWith("/messages"));
  assert.deepEqual(envio?.body, {
    messaging_product: "whatsapp",
    to: "573001112233",
    type: "template",
    template: {
      name: "enganche_nueva_postulacion",
      language: { code: "es" },
      components: [{ type: "body", parameters: [{ type: "text", text: "Ventanas corredizas" }] }],
    },
  });
  assert.equal(envios[0].estado, "enviado");
});

test("nunca envía dos veces el mismo aviso", async () => {
  const { deps, llamadasMeta } = escenario({});
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "enviado");
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "duplicado");
  assert.equal(llamadasMeta.filter((l) => l.url.endsWith("/messages")).length, 1);
});

test("sin variable de entorno no hace nada (ni consulta a Meta)", async () => {
  const { deps, llamadasMeta } = escenario({ env: { WHATSAPP_AVISO_NUEVA_POSTULACION_TEMPLATE: undefined } });
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "sin_configurar");
  assert.equal(llamadasMeta.length, 0);
});

test("si Meta pasó la plantilla a MARKETING, no se envía", async () => {
  const { deps, llamadasMeta } = escenario({
    plantilla: { name: "enganche_nueva_postulacion", status: "APPROVED", category: "MARKETING", language: "es" },
  });
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "plantilla_no_usable");
  assert.equal(llamadasMeta.filter((l) => l.url.endsWith("/messages")).length, 0);
});

test("plantilla todavía en revisión: no se envía", async () => {
  const { deps } = escenario({
    plantilla: { name: "enganche_nueva_postulacion", status: "PENDING", category: "UTILITY", language: "es" },
  });
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "plantilla_no_usable");
});

test("sin la cuenta de WhatsApp Business no se puede verificar: no se envía", async () => {
  const { deps } = escenario({ env: { WHATSAPP_BUSINESS_ACCOUNT_ID: undefined } });
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "sin_verificacion");
});

test("respeta a quien apagó los avisos por WhatsApp y a quien no tiene celular válido", async () => {
  assert.equal(
    await enviarAvisoWhatsApp(peticion, escenario({ usuario: { celular: "+573001112233", whatsapp_avisos: false } }).deps),
    "desactivado_por_usuario"
  );
  assert.equal(await enviarAvisoWhatsApp(peticion, escenario({ usuario: null }).deps), "sin_destinatario");
  assert.equal(
    await enviarAvisoWhatsApp(peticion, escenario({ usuario: { celular: "+1555", whatsapp_avisos: true } }).deps),
    "sin_destinatario"
  );
});

test("parámetros que no coinciden con la plantilla: no se envía", async () => {
  const { deps } = escenario({});
  assert.equal(await enviarAvisoWhatsApp({ ...peticion, parametros: ["a", "b"] }, deps), "parametros_invalidos");
});

test("error de Meta: queda registrado como fallido y no lanza error", async () => {
  const { deps, envios } = escenario({ respuestaEnvio: { ok: false, cuerpo: { error: { code: 131026, message: "No entregable" } } } });
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "fallo_meta");
  assert.equal(envios[0].estado, "fallido");
  assert.equal(envios[0].codigo, "131026");
});

test("caída de red o timeout: tampoco lanza error", async () => {
  const { deps, envios } = escenario({ respuestaEnvio: "red" });
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "fallo_meta");
  assert.equal(envios[0].codigo, "red");
});

test("plantilla pausada por Meta: se deja de intentar con ella un rato", async () => {
  const { deps, llamadasMeta } = escenario({ respuestaEnvio: { ok: false, cuerpo: { error: { code: 132015 } } } });
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "fallo_meta");
  assert.equal(await enviarAvisoWhatsApp({ ...peticion, clave: ["pub-2"] }, deps), "plantilla_no_usable");
  assert.equal(llamadasMeta.filter((l) => l.url.endsWith("/messages")).length, 1);
});

test("sin la tabla de la migración 0044: no envía y no lanza error", async () => {
  const { deps, llamadasMeta } = escenario({ fallaTabla: true });
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "error_interno");
  assert.equal(llamadasMeta.filter((l) => l.url.endsWith("/messages")).length, 0);
});

test("cupo diario lleno: no escribe a personas nuevas", async () => {
  const envios: Envio[] = Array.from({ length: 230 }, (_, i) => ({ clave: `k${i}`, celular: `+57300000${i}`, estado: "enviado" }));
  const { deps } = escenario({ envios });
  assert.equal(await enviarAvisoWhatsApp(peticion, deps), "limite_diario");
});

test("avisos masivos solo usan la mitad del cupo", async () => {
  const envios: Envio[] = Array.from({ length: 115 }, (_, i) => ({ clave: `k${i}`, celular: `+57300000${i}`, estado: "enviado" }));
  const { deps } = escenario({
    envios,
    plantilla: { name: "enganche_oferta_urgente_cerca", status: "APPROVED", category: "UTILITY", language: "es" },
  });
  assert.equal(
    await enviarAvisoWhatsApp({ aviso: "oferta_urgente_cerca", celular: "+573001112233", parametros: ["Fachada", "Cali"], clave: ["pub-9"] }, deps),
    "limite_masivo"
  );
});

test("aviso masivo: con la plantilla en MARKETING se sabe con una sola pregunta a Meta y sin tocar la base", async () => {
  const { deps, llamadasMeta } = escenario({
    plantilla: { name: "enganche_oferta_urgente_cerca", status: "APPROVED", category: "MARKETING", language: "es" },
  });
  deps.query = async () => {
    throw new Error("no debe consultar la base");
  };
  assert.equal(await avisoWhatsAppDisponible("oferta_urgente_cerca", deps), false);
  assert.equal(llamadasMeta.length, 1);
});

test("aviso masivo: disponible si la plantilla está aprobada y es UTILITY; no lo está sin configurar", async () => {
  const lista = escenario({
    plantilla: { name: "enganche_oferta_urgente_cerca", status: "APPROVED", category: "UTILITY", language: "es" },
  });
  assert.equal(await avisoWhatsAppDisponible("oferta_urgente_cerca", lista.deps), true);
  const sin = escenario({ env: { WHATSAPP_AVISO_OFERTA_URGENTE_TEMPLATE: undefined } });
  assert.equal(await avisoWhatsAppDisponible("oferta_urgente_cerca", sin.deps), false);
  assert.equal(sin.llamadasMeta.length, 0);
});
