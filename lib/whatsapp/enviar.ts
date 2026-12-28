// Envío protegido de un aviso por WhatsApp (plantilla "Utility" de Meta).
//
// Reglas, en este orden — si cualquiera falla, el aviso NO sale por WhatsApp,
// se deja constancia en los logs y la acción del usuario sigue normal (el
// push se envía aparte, igual que siempre):
//   1. La plantilla está configurada (variable de entorno con su nombre).
//   2. Los parámetros coinciden con las variables de la plantilla.
//   3. La persona tiene celular válido y no apagó los avisos por WhatsApp.
//   4. Meta confirma que la plantilla está APROBADA, es UTILITY y en español
//      (se consulta a Meta y se guarda 15 minutos). Si Meta la pasó a
//      MARKETING, no se envía.
//   5. Hay cupo: menos de N personas distintas en 24 h (límite de Meta), los
//      avisos masivos solo usan la mitad, y máximo 6 avisos por persona al día.
//   6. Nunca se envía dos veces el mismo aviso (clave única en la base).
//
// Esta función NUNCA lanza error.

import { query as queryReal } from "@/lib/db";
import {
  AVISOS,
  IDIOMA_PLANTILLAS,
  claveIdempotencia,
  decidirCupo,
  destinoMeta,
  errorBloqueaPlantilla,
  limiteDiario,
  nombrePlantilla,
  plantillaUsable,
  prepararParametros,
  type ClaveAviso,
} from "./plantillas";

const GRAPH = "https://graph.facebook.com/v21.0";
const TIMEOUT_MS = 8000;
const CACHE_PLANTILLA_MS = 15 * 60 * 1000;
const BLOQUEO_PLANTILLA_MS = 60 * 60 * 1000;

export type ResultadoWhatsApp =
  | "enviado"
  | "sin_configurar"
  | "parametros_invalidos"
  | "sin_destinatario"
  | "desactivado_por_usuario"
  | "plantilla_no_usable"
  | "sin_verificacion"
  | "limite_diario"
  | "limite_masivo"
  | "limite_persona"
  | "duplicado"
  | "fallo_meta"
  | "error_interno";

type Filas<T> = { rows: T[] };

export type Dependencias = {
  query: <T>(sql: string, params?: unknown[]) => Promise<Filas<T>>;
  fetch: typeof fetch;
  env: Record<string, string | undefined>;
  ahora: () => number;
};

const depsReales: Dependencias = {
  query: (sql, params) => queryReal(sql, params as unknown[]) as never,
  fetch: (...args) => fetch(...args),
  env: process.env,
  ahora: () => Date.now(),
};

export type PeticionAviso = {
  aviso: ClaveAviso;
  // A quién: por id de usuario o por celular guardado (+57...).
  usuarioId?: string;
  celular?: string;
  parametros: string[];
  // Partes de la clave anti-duplicados (p. ej. ["elegido", publicacionId]).
  // Se le agrega el aviso y el destinatario automáticamente.
  clave: string[];
  // Si se da, el mismo aviso puede repetirse una vez por ventana.
  ventanaMs?: number;
};

// Caché por instancia del servidor: nombre de plantilla → si se puede usar.
const cachePlantillas = new Map<string, { usable: boolean; vence: number }>();

export function _limpiarCacheParaPruebas() {
  cachePlantillas.clear();
}

function enmascarar(celular: string): string {
  return `***${celular.slice(-4)}`;
}

async function plantillaVerificada(nombre: string, deps: Dependencias): Promise<boolean | "sin_verificacion"> {
  const ahora = deps.ahora();
  const enCache = cachePlantillas.get(nombre);
  if (enCache && enCache.vence > ahora) return enCache.usable;

  const waba = deps.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim();
  if (!waba) {
    // Sin la cuenta de WhatsApp Business no se puede confirmar la categoría.
    // Por seguridad no se envía, salvo que se apague esta revisión a propósito.
    return deps.env.WHATSAPP_SIN_VERIFICAR_PLANTILLA === "1" ? true : "sin_verificacion";
  }

  let usable = false;
  try {
    const url = `${GRAPH}/${encodeURIComponent(waba)}/message_templates?name=${encodeURIComponent(nombre)}&fields=name,status,category,language&limit=50`;
    const res = await deps.fetch(url, {
      headers: { Authorization: `Bearer ${deps.env.WHATSAPP_ACCESS_TOKEN}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) {
      const cuerpo = (await res.json()) as { data?: { name?: string; status?: string; category?: string; language?: string }[] };
      const exacta = (cuerpo.data ?? []).find((t) => t.name === nombre && t.language === IDIOMA_PLANTILLAS) ?? null;
      usable = plantillaUsable(exacta);
      if (!usable) {
        console.warn(
          `[Enganche] Plantilla de WhatsApp "${nombre}" no se usa: ${exacta ? `estado ${exacta.status}, categoría ${exacta.category}` : "no existe en español"}.`
        );
      }
    } else {
      console.error(`[Enganche] No se pudo consultar la plantilla "${nombre}" en Meta (${res.status}).`);
      // No se guarda en caché un fallo de red/permiso: se reintenta en el próximo aviso.
      return false;
    }
  } catch (err) {
    console.error(`[Enganche] Error consultando la plantilla "${nombre}" en Meta:`, (err as Error).message);
    return false;
  }

  cachePlantillas.set(nombre, { usable, vence: ahora + CACHE_PLANTILLA_MS });
  return usable;
}

export async function enviarAvisoWhatsApp(
  peticion: PeticionAviso,
  deps: Dependencias = depsReales
): Promise<ResultadoWhatsApp> {
  try {
    return await enviar(peticion, deps);
  } catch (err) {
    console.error(`[Enganche] Error interno en aviso de WhatsApp "${peticion.aviso}":`, (err as Error).message);
    return "error_interno";
  }
}

// Para avisos masivos: revisa UNA vez, sin tocar la base, si este aviso puede
// salir hoy por WhatsApp (configurado, y plantilla aprobada y UTILITY). Así no
// se consulta a cada persona cuando de todos modos no va a salir ninguno.
export async function avisoWhatsAppDisponible(aviso: ClaveAviso, deps: Dependencias = depsReales): Promise<boolean> {
  const { env } = deps;
  const plantilla = nombrePlantilla(aviso, env);
  if (!env.WHATSAPP_ACCESS_TOKEN?.trim() || !env.WHATSAPP_PHONE_NUMBER_ID?.trim() || !plantilla) return false;
  return (await plantillaVerificada(plantilla, deps)) === true;
}

async function enviar(p: PeticionAviso, deps: Dependencias): Promise<ResultadoWhatsApp> {
  const { env } = deps;
  const definicion = AVISOS[p.aviso];
  const token = env.WHATSAPP_ACCESS_TOKEN?.trim();
  const telefonoId = env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const plantilla = nombrePlantilla(p.aviso, env);
  if (!token || !telefonoId || !plantilla) return "sin_configurar";

  const parametros = prepararParametros(p.aviso, p.parametros);
  if (!parametros) {
    console.error(`[Enganche] Aviso "${p.aviso}": se esperaban ${definicion.variables} parámetros válidos.`);
    return "parametros_invalidos";
  }

  // Destinatario y preferencia de avisos por WhatsApp.
  const fila = p.usuarioId
    ? await deps.query<{ celular: string; whatsapp_avisos: boolean }>(
        "select celular, whatsapp_avisos from usuarios where id = $1",
        [p.usuarioId]
      )
    : await deps.query<{ celular: string; whatsapp_avisos: boolean }>(
        "select celular, whatsapp_avisos from usuarios where celular = $1 limit 1",
        [p.celular ?? ""]
      );
  const usuario = fila.rows[0];
  if (!usuario) return "sin_destinatario";
  if (usuario.whatsapp_avisos === false) return "desactivado_por_usuario";
  const destino = destinoMeta(usuario.celular);
  if (!destino) return "sin_destinatario";

  const verificada = await plantillaVerificada(plantilla, deps);
  if (verificada === "sin_verificacion") {
    console.warn(`[Enganche] Aviso "${p.aviso}" sin enviar por WhatsApp: falta WHATSAPP_BUSINESS_ACCOUNT_ID para verificar la plantilla.`);
    return "sin_verificacion";
  }
  if (!verificada) return "plantilla_no_usable";

  // Cupo de las últimas 24 h (envíos reservados o hechos).
  const cupo = await deps.query<{ personas: string; ya_contactada: boolean | null; a_esta_persona: string }>(
    `select count(distinct celular) as personas,
            bool_or(celular = $1) as ya_contactada,
            count(*) filter (where celular = $1) as a_esta_persona
     from whatsapp_envios
     where creado_en > now() - interval '24 hours'
       and estado in ('reservado', 'enviado')`,
    [usuario.celular]
  );
  const c = cupo.rows[0];
  const decision = decidirCupo({
    tipo: definicion.tipo,
    personasDistintas24h: Number(c?.personas ?? 0),
    personaYaContactada24h: Boolean(c?.ya_contactada),
    enviosAEstaPersona24h: Number(c?.a_esta_persona ?? 0),
    limite: limiteDiario(env),
  });
  if (decision !== "ok") {
    console.warn(`[Enganche] Aviso "${p.aviso}" a ${enmascarar(usuario.celular)} sin enviar por WhatsApp: ${decision}.`);
    return decision;
  }

  // Reserva anti-duplicados: si la clave ya existe, este aviso ya salió.
  const clave = claveIdempotencia([p.aviso, ...p.clave, usuario.celular], p.ventanaMs, deps.ahora());
  const reserva = await deps.query<{ id: string }>(
    `insert into whatsapp_envios (clave, aviso, plantilla, celular, estado)
     values ($1, $2, $3, $4, 'reservado')
     on conflict (clave) do nothing
     returning id`,
    [clave, p.aviso, plantilla, usuario.celular]
  );
  const envioId = reserva.rows[0]?.id;
  if (!envioId) return "duplicado";

  const plantillaMeta: Record<string, unknown> = { name: plantilla, language: { code: IDIOMA_PLANTILLAS } };
  if (parametros.length > 0) {
    plantillaMeta.components = [{ type: "body", parameters: parametros.map((text) => ({ type: "text", text })) }];
  }

  let codigoError: number | undefined;
  let detalle = "";
  try {
    const res = await deps.fetch(`${GRAPH}/${encodeURIComponent(telefonoId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: destino, type: "template", template: plantillaMeta }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const cuerpo = (await res.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { code?: number; message?: string };
    };
    if (res.ok) {
      await deps.query("update whatsapp_envios set estado = 'enviado', wamid = $2, actualizado_en = now() where id = $1", [
        envioId,
        cuerpo.messages?.[0]?.id ?? null,
      ]);
      return "enviado";
    }
    codigoError = cuerpo.error?.code;
    detalle = `${res.status} ${cuerpo.error?.message ?? ""}`.trim();
  } catch (err) {
    detalle = (err as Error).message;
  }

  console.error(`[Enganche] Falló el aviso "${p.aviso}" por WhatsApp a ${enmascarar(usuario.celular)} (código ${codigoError ?? "?"}): ${detalle}`);
  await deps.query("update whatsapp_envios set estado = 'fallido', codigo_error = $2, actualizado_en = now() where id = $1", [
    envioId,
    codigoError !== undefined ? String(codigoError) : "red",
  ]);
  if (errorBloqueaPlantilla(codigoError)) {
    cachePlantillas.set(plantilla, { usable: false, vence: deps.ahora() + BLOQUEO_PLANTILLA_MS });
  }
  return "fallo_meta";
}
