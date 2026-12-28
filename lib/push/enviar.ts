import webpush from "web-push";
import { conLimite } from "@/lib/conLimite";
import { query as queryReal } from "@/lib/db";
import { obtenerClavesVapid } from "./vapid";

export type AvisoPush = {
  titulo: string;
  cuerpo: string;
  // Ruta dentro de la app a abrir al tocar el aviso, p. ej. "/publicaciones/123".
  url?: string;
  // Avisos con la misma etiqueta se reemplazan entre sí en lugar de apilarse.
  tag?: string;
};

const FALLOS_PARA_BORRAR = 5;
const TIMEOUT_MS = 8000;
// Envíos simultáneos a los servicios de notificaciones de los navegadores.
const ENVIOS_A_LA_VEZ = 20;

// Solo se envía a los servicios de notificaciones de los navegadores. Sin esta
// lista, quien se suscribe podría poner cualquier dirección y hacer que el
// servidor le haga peticiones (SSRF).
const SERVICIOS_PUSH = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
];

export function endpointPermitido(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:") return false;
    return SERVICIOS_PUSH.some((s) => url.hostname === s || url.hostname.endsWith(`.${s}`));
  } catch {
    return false;
  }
}

let configurado = false;
function configurar() {
  if (configurado) return;
  const claves = obtenerClavesVapid();
  webpush.setVapidDetails("mailto:Enganche.App.Contacto@gmail.com", claves.publica, claves.privada);
  configurado = true;
}

type Suscripcion = { id: string; endpoint: string; p256dh: string; auth: string };

export type DependenciasPush = {
  query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  enviar: (suscripcion: Suscripcion, carga: string) => Promise<unknown>;
};

const depsReales: DependenciasPush = {
  query: (sql, params) => queryReal(sql, params) as never,
  enviar: (s, carga) => {
    configurar();
    return webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, {
      TTL: 60 * 60 * 24,
      urgency: "high",
      timeout: TIMEOUT_MS,
    });
  },
};

type ResultadoEnvio = "entregado" | "vencida" | "fallo";

async function enviarUna(s: Suscripcion, carga: string, deps: DependenciasPush): Promise<ResultadoEnvio> {
  if (!endpointPermitido(s.endpoint)) return "vencida";
  try {
    await deps.enviar(s, carga);
    return "entregado";
  } catch (err) {
    const estado = (err as { statusCode?: number }).statusCode;
    // 404/410: el dispositivo canceló los avisos o desinstaló la app.
    if (estado === 404 || estado === 410) return "vencida";
    console.error(`[Enganche] No se pudo enviar el aviso push (${estado ?? "sin respuesta"}):`, (err as Error).message);
    return "fallo";
  }
}

// Primero salen todos los avisos y al final se anota el resultado en la base
// con una sola consulta por tipo, sin importar cuántos dispositivos sean.
async function enviarASuscripciones(suscripciones: Suscripcion[], aviso: AvisoPush, deps: DependenciasPush = depsReales): Promise<number> {
  if (suscripciones.length === 0) return 0;
  const carga = JSON.stringify({ titulo: aviso.titulo, cuerpo: aviso.cuerpo, url: aviso.url ?? "/", tag: aviso.tag });
  const resultados = await conLimite(suscripciones, ENVIOS_A_LA_VEZ, (s) => enviarUna(s, carga, deps));
  const idsCon = (r: ResultadoEnvio) => suscripciones.filter((_, i) => resultados[i] === r).map((s) => s.id);
  const entregadas = idsCon("entregado");
  const vencidas = idsCon("vencida");
  const falladas = idsCon("fallo");

  try {
    if (entregadas.length > 0) {
      await deps.query("update push_suscripciones set fallos = 0, ultimo_envio_en = now() where id = any($1::uuid[])", [entregadas]);
    }
    if (vencidas.length > 0) {
      await deps.query("delete from push_suscripciones where id = any($1::uuid[])", [vencidas]);
    }
    if (falladas.length > 0) {
      await deps.query("update push_suscripciones set fallos = fallos + 1 where id = any($1::uuid[])", [falladas]);
      await deps.query("delete from push_suscripciones where id = any($1::uuid[]) and fallos >= $2", [falladas, FALLOS_PARA_BORRAR]);
    }
  } catch (err) {
    // Los avisos ya salieron: solo quedó sin anotar el resultado.
    console.error("[Enganche] No se pudo anotar el resultado de los avisos push:", (err as Error).message);
  }
  return entregadas.length;
}

// El mismo aviso para muchas personas: una sola consulta trae todos los
// dispositivos. Usar siempre esta, y no enviarPushAUsuario dentro de un
// Promise.all, que gasta una conexión a la base por persona y con cientos de
// personas agota el pool. Devuelve cuántos dispositivos había y a cuántos
// llegó. Nunca lanza error.
export async function enviarPushAUsuarios(
  usuarioIds: string[],
  aviso: AvisoPush,
  deps: DependenciasPush = depsReales
): Promise<{ dispositivos: number; entregados: number }> {
  if (usuarioIds.length === 0) return { dispositivos: 0, entregados: 0 };
  const buscar = () =>
    deps.query<Suscripcion>("select id, endpoint, p256dh, auth from push_suscripciones where usuario_id = any($1::uuid[])", [usuarioIds]);
  try {
    // De esta consulta depende el aviso de todos: si falla, se intenta otra vez.
    const r = await buscar().catch(buscar);
    const entregados = await enviarASuscripciones(r.rows, aviso, deps);
    return { dispositivos: r.rows.length, entregados };
  } catch (err) {
    console.error(`[Enganche] Error enviando un aviso push a ${usuarioIds.length} personas:`, err);
    return { dispositivos: 0, entregados: 0 };
  }
}

// Nunca lanza error: un aviso fallido no debe tumbar la operación que lo causó.
export async function enviarPushAUsuario(usuarioId: string, aviso: AvisoPush): Promise<void> {
  try {
    const r = await queryReal<Suscripcion>(
      "select id, endpoint, p256dh, auth from push_suscripciones where usuario_id = $1",
      [usuarioId]
    );
    await enviarASuscripciones(r.rows, aviso);
  } catch (err) {
    console.error("[Enganche] Error enviando aviso push:", err);
  }
}

// Devuelve a cuántos dispositivos llegó el aviso (0 = la persona no tiene los
// avisos activados, o el envío falló). Nunca lanza error.
export async function enviarPushACelular(celular: string, aviso: AvisoPush): Promise<number> {
  try {
    const r = await queryReal<Suscripcion>(
      `select s.id, s.endpoint, s.p256dh, s.auth
       from push_suscripciones s join usuarios u on u.id = s.usuario_id
       where u.celular = $1`,
      [celular]
    );
    return await enviarASuscripciones(r.rows, aviso);
  } catch (err) {
    console.error("[Enganche] Error enviando aviso push:", err);
    return 0;
  }
}

// Para el aviso de bienvenida al activar: solo a ese dispositivo.
export async function enviarPushAEndpoint(usuarioId: string, endpoint: string, aviso: AvisoPush): Promise<boolean> {
  try {
    const r = await queryReal<Suscripcion>(
      "select id, endpoint, p256dh, auth from push_suscripciones where usuario_id = $1 and endpoint = $2",
      [usuarioId, endpoint]
    );
    return (await enviarASuscripciones(r.rows, aviso)) > 0;
  } catch (err) {
    console.error("[Enganche] Error enviando aviso push de prueba:", err);
    return false;
  }
}
