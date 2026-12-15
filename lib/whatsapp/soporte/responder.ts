// Asistente virtual de soporte por WhatsApp: contesta con Claude (API de
// Anthropic) los mensajes que llegan a la línea de soporte de Enganche.
//
// Se llama desde el webhook /api/webhooks/whatsapp DESPUÉS de responderle a
// Meta (con after()), así Meta no espera ni reintenta.
//
// Apagado por defecto: solo contesta con SOPORTE_IA_ACTIVO = "1" y
// ANTHROPIC_API_KEY. Con SOPORTE_IA_SOLO_PARA contesta solo a esos números.
// Esta función NUNCA lanza error.

import Anthropic from "@anthropic-ai/sdk";
import { query as queryReal } from "@/lib/db";
import { alertarAdmins } from "@/lib/push/alertaAdmin";
import { excedioLimite, registrarIntento } from "@/lib/rateLimit";
import { horasPausaHumana, pausaHumanaActiva } from "./bandeja";
import { INSTRUCCIONES_SOPORTE } from "./conocimiento";
import { enviarTextoWhatsApp } from "./enviarTexto";
import {
  FORMATO_RESPUESTA,
  MODELO_SOPORTE,
  RESPUESTA_DE_RESPALDO,
  RESPUESTA_SIN_TEXTO,
  armarTurnos,
  interpretarDecision,
  maxRespuestasPorDia,
  soporteActivoPara,
  type DecisionSoporte,
  type FilaHistorial,
  type TurnoModelo,
} from "./reglas";

// Espera corta antes de contestar: si la persona manda varios mensajes
// seguidos, se contesta una sola vez a todos.
const ESPERA_AGRUPAR_MS = 4000;
const VENTANA_ALERTA_MS = 2 * 60 * 60 * 1000;

export type MensajeSoporte = {
  wamid: string;
  celular: string; // +57XXXXXXXXXX
  nombre: string | null;
  tipo: string;
  texto: string | null;
};

type Filas<T> = { rows: T[] };

export type DependenciasSoporte = {
  query: <T>(sql: string, params?: unknown[]) => Promise<Filas<T>>;
  fetch: typeof fetch;
  env: Record<string, string | undefined>;
  esperar: (ms: number) => Promise<void>;
  pedirAlModelo: (turnos: TurnoModelo[], env: Record<string, string | undefined>) => Promise<DecisionSoporte | null>;
  alertarAdmins: (tipo: string, titulo: string, cuerpo: string, url?: string, ventanaMs?: number) => Promise<void>;
  excedioLimite: (bucket: string, clave: string, limite: number, ventanaMs: number) => Promise<boolean>;
  registrarIntento: (bucket: string, clave: string) => Promise<void>;
};

export type ResultadoSoporte =
  | "apagado"
  | "humano_atiende"
  | "agrupado"
  | "ya_respondido"
  | "limite_diario"
  | "sin_turnos"
  | "respondido"
  | "pasado_a_humano"
  | "fallo_envio"
  | "error_interno";

function enmascarar(celular: string): string {
  return `***${celular.slice(-4)}`;
}

// Llamada real a la API de Anthropic. Respuesta estructurada (JSON) para
// saber si hay que pasar el caso a una persona. Si el modelo se niega o la
// respuesta no se puede leer, devuelve null.
async function pedirAlModeloReal(turnos: TurnoModelo[], env: Record<string, string | undefined>): Promise<DecisionSoporte | null> {
  const cliente = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY?.trim(), timeout: 45_000, maxRetries: 1 });
  const respuesta = await cliente.beta.messages.create({
    model: MODELO_SOPORTE,
    max_tokens: 16000,
    // Si el modelo principal declina por sus filtros de seguridad, la API
    // reintenta sola con un modelo de respaldo dentro de la misma llamada.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [{ type: "text", text: INSTRUCCIONES_SOPORTE, cache_control: { type: "ephemeral" } }],
    messages: turnos,
    output_config: { effort: "low", format: FORMATO_RESPUESTA },
  });
  if (respuesta.stop_reason === "refusal") {
    console.warn("[Enganche] Soporte IA: el modelo no quiso responder este mensaje.");
    return null;
  }
  const texto = respuesta.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return interpretarDecision(texto);
}

const depsReales: DependenciasSoporte = {
  query: (sql, params) => queryReal(sql, params as unknown[]) as never,
  fetch: (...args) => fetch(...args),
  env: process.env,
  esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
  pedirAlModelo: pedirAlModeloReal,
  alertarAdmins,
  excedioLimite,
  registrarIntento,
};

// Aviso push al admin de un mensaje nuevo que el asistente no va a contestar
// (está apagado o una persona del equipo atiende esa conversación). Máximo
// uno cada 30 minutos por número.
export async function avisarMensajeNuevo(
  m: Pick<MensajeSoporte, "celular" | "nombre" | "texto">,
  deps: Pick<DependenciasSoporte, "alertarAdmins"> = depsReales
): Promise<void> {
  const vista = (m.texto ?? "(mensaje sin texto)").slice(0, 120);
  await deps.alertarAdmins(
    `soporte-nuevo-${m.celular}`,
    `Soporte WhatsApp: ${m.nombre ?? "mensaje nuevo"}`,
    vista,
    `/admin/soporte/${m.celular.replace(/\D/g, "")}`,
    30 * 60 * 1000
  );
}

export async function responderMensajeSoporte(m: MensajeSoporte, deps: DependenciasSoporte = depsReales): Promise<ResultadoSoporte> {
  try {
    return await responder(m, deps);
  } catch (err) {
    console.error("[Enganche] Soporte IA: error interno:", (err as Error).message);
    return "error_interno";
  }
}

async function responder(m: MensajeSoporte, deps: DependenciasSoporte): Promise<ResultadoSoporte> {
  if (!soporteActivoPara(m.celular, deps.env)) return "apagado";

  // Si una persona del equipo contestó hace poco desde la bandeja, el
  // asistente no se mete en esa conversación; solo avisa al admin.
  const humana = await deps.query<{ ultima: Date | string | null }>(
    "select max(creado_en) as ultima from whatsapp_soporte_respuestas where celular = $1 and origen = 'humano'",
    [m.celular]
  );
  const ultimaHumana = humana.rows[0]?.ultima ? new Date(humana.rows[0].ultima) : null;
  if (pausaHumanaActiva(ultimaHumana, horasPausaHumana(deps.env))) {
    await avisarMensajeNuevo(m, deps);
    return "humano_atiende";
  }

  // Varios mensajes seguidos: contesta solo la invocación del último.
  await deps.esperar(ESPERA_AGRUPAR_MS);
  const ultimo = await deps.query<{ wamid: string }>(
    "select wamid from whatsapp_entrantes where celular = $1 order by recibido_en desc, creado_en desc limit 1",
    [m.celular]
  );
  if (ultimo.rows[0] && ultimo.rows[0].wamid !== m.wamid) return "agrupado";

  const yaRespondido = await deps.query<{ n: string }>(
    `select count(*) as n from whatsapp_soporte_respuestas r
     where r.celular = $1
       and r.creado_en >= (select recibido_en from whatsapp_entrantes where wamid = $2)`,
    [m.celular, m.wamid]
  );
  if (Number(yaRespondido.rows[0]?.n ?? 0) > 0) return "ya_respondido";

  const limite = maxRespuestasPorDia(deps.env);
  if (await deps.excedioLimite("soporte_ia", m.celular, limite, 24 * 60 * 60 * 1000)) {
    console.warn(`[Enganche] Soporte IA: ${enmascarar(m.celular)} llegó al límite diario de respuestas.`);
    await deps.alertarAdmins(
      `soporte-limite-${m.celular}`,
      "Soporte WhatsApp: límite diario",
      `${m.nombre ?? "Alguien"} (${m.celular}) escribió muchas veces hoy y el asistente dejó de contestar.`,
      "/admin",
      VENTANA_ALERTA_MS
    );
    return "limite_diario";
  }

  let decision: DecisionSoporte | null;
  if (!m.texto?.trim()) {
    decision = { respuesta: RESPUESTA_SIN_TEXTO, pasarAHumano: false, motivo: "" };
  } else {
    const historial = await deps.query<{ rol: "usuario" | "asistente"; texto: string | null; en: Date | string }>(
      `select * from (
         select 'usuario' as rol, texto, recibido_en as en from whatsapp_entrantes
         where celular = $1 and recibido_en > now() - interval '7 days'
         union all
         select 'asistente' as rol, texto, creado_en as en from whatsapp_soporte_respuestas
         where celular = $1 and creado_en > now() - interval '7 days'
       ) h order by en desc limit 40`,
      [m.celular]
    );
    const filas: FilaHistorial[] = historial.rows.map((r) => ({ rol: r.rol, texto: r.texto, en: new Date(r.en) }));
    const turnos = armarTurnos(filas);
    if (turnos.length === 0) return "sin_turnos";
    try {
      decision = await deps.pedirAlModelo(turnos, deps.env);
    } catch (err) {
      console.error("[Enganche] Soporte IA: falló la llamada al modelo:", (err as Error).message);
      decision = null;
    }
    if (!decision) decision = { respuesta: RESPUESTA_DE_RESPALDO, pasarAHumano: true, motivo: "El asistente no pudo responder este mensaje." };
  }

  await deps.registrarIntento("soporte_ia", m.celular);
  const wamidRespuesta = await enviarTextoWhatsApp(m.celular, decision.respuesta, deps);
  if (wamidRespuesta === null) return "fallo_envio";

  await deps.query(
    `insert into whatsapp_soporte_respuestas (celular, texto, wamid, pasar_a_humano, motivo, en_respuesta_a, origen)
     values ($1, $2, $3, $4, $5, $6, 'ia')`,
    [m.celular, decision.respuesta, wamidRespuesta || null, decision.pasarAHumano, decision.motivo || null, m.wamid]
  );

  if (!decision.pasarAHumano) {
    await deps.query("update whatsapp_entrantes set atendido = true where celular = $1 and atendido = false", [m.celular]);
    console.info(`[Enganche] Soporte IA respondió a ${enmascarar(m.celular)}.`);
    return "respondido";
  }

  const resumen = `${m.nombre ?? "Alguien"} (${m.celular}): ${decision.motivo || "pide hablar con una persona"}`;
  await deps.alertarAdmins(`soporte-${m.celular}`, "Soporte WhatsApp: necesitan una persona", resumen, `/admin/soporte/${m.celular.replace(/\D/g, "")}`, VENTANA_ALERTA_MS);
  const avisoA = deps.env.SOPORTE_AVISO_CELULAR?.trim();
  if (avisoA) await enviarTextoWhatsApp(avisoA, `Soporte Enganche: ${resumen}`, deps);
  console.info(`[Enganche] Soporte IA pasó a una persona el caso de ${enmascarar(m.celular)}.`);
  return "pasado_a_humano";
}
