import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { alertarAdmins } from "@/lib/push/alertaAdmin";
import { soloRecibeSms } from "@/lib/auth/soloSms";

// SMS con otp.com: ellos generan, envían y comprueban el código (y cuentan los
// intentos). Solo guardamos el otp_id que devuelve el envío, en una cookie
// firmada y de corta vida, para poder verificar después sin otra tabla.
const API_BASE = "https://api.otp.com/api/v1/otp";
const COOKIE = "enganche_otp_sms";
const COOKIE_MAX_AGE_SEG = 60 * 10; // 10 minutos
const TIMEOUT_MS = 10_000;
// El envío tiene hasta dos intentos; con 4,5 s cada uno cabe en el límite de 10 s de la función.
const TIMEOUT_ENVIO_MS = 4_500;

// Una clave nunca lleva espacios: se quitan saltos de línea que se cuelan al pegarla en Vercel.
function claveOtpCom(): string | undefined {
  return process.env.OTP_COM_API_KEY?.replace(/\s+/g, "") || undefined;
}

// Una clave de prueba (otp_test_...) no envía mensajes y acepta siempre 123456:
// en producción dejaría entrar a cualquiera a cualquier cuenta. Por eso, ahí el
// canal SMS se considera apagado aunque la variable exista.
export function otpComConfigurado(): boolean {
  const clave = claveOtpCom();
  if (!clave) return false;
  if (process.env.NODE_ENV === "production" && clave.startsWith("otp_test_")) {
    console.error("[Enganche] OTP_COM_API_KEY es una clave de PRUEBA en producción: el canal SMS queda apagado.");
    return false;
  }
  return true;
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

function secretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Falta la variable de entorno AUTH_SECRET");
  return new TextEncoder().encode(secret);
}

function encabezados(extra: Record<string, string> = {}): Record<string, string> {
  return {
    Authorization: `Bearer ${claveOtpCom()}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function guardarOtpId(celular: string, otpId: string): Promise<void> {
  const jwt = await new SignJWT({ celular, otpId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${COOKIE_MAX_AGE_SEG}s`)
    .sign(secretKey());
  const store = await cookies();
  store.set(COOKIE, jwt, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE_SEG,
  });
}

async function leerOtpId(celular: string): Promise<string | null> {
  const store = await cookies();
  const jwt = store.get(COOKIE)?.value;
  if (!jwt) return null;
  try {
    const { payload } = await jwtVerify(jwt, secretKey());
    if (payload.celular !== celular || typeof payload.otpId !== "string") return null;
    return payload.otpId;
  } catch {
    return null;
  }
}

export async function limpiarOtpComPendiente(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE);
}

// "entregadoPor" es el canal que eligió otp.com según sus Rutas (sms, whatsapp…).
export type EnvioOtpCom = { ok: true; entregadoPor: string } | { ok: false; limite: boolean };

export async function enviarSmsOtpCom(
  celular: string,
  clientIp?: string,
  intento = 0,
  // "whatsapp": la persona lo pidió a mano porque el SMS no le llegó. Se fuerza ese
  // canal de otp.com (la ruta de respaldo no salta si el operador marcó el SMS como entregado).
  forzarCanal?: "whatsapp"
): Promise<EnvioOtpCom> {
  if (soloRecibeSms(celular)) return enviarSoloSms(celular, clientIp, intento);
  if (forzarCanal) {
    // Camino documentado por otp.com: POST /otp/resend con el canal pedido sobre el
    // envío pendiente (el campo "channel" en /send no está documentado y otp.com
    // lo ignoró: los pedidos de WhatsApp salieron igual por SMS).
    const reenviado = await reenviarPorCanal(celular, forzarCanal);
    if (reenviado) return reenviado;
    const forzado = await enviarUnaVez(celular, clientIp, intento, forzarCanal);
    return "noSirve" in forzado ? { ok: false, limite: false } : forzado;
  }
  const primero = await enviarUnaVez(celular, clientIp, intento);
  if (!("noSirve" in primero)) return primero;
  // Las Rutas de otp.com eligieron un canal que no entrega un código para
  // escribir (p. ej. WhatsApp con enlace). Para no dejar a la persona sin
  // código, se pide de nuevo forzando el SMS.
  const porSms = await enviarUnaVez(celular, clientIp, intento, "sms");
  return "noSirve" in porSms ? { ok: false, limite: false } : porSms;
}

// Para un celular de OTP_SOLO_SMS el código tiene que llegar por SMS aunque las
// Rutas de otp.com elijan WhatsApp. Camino documentado por otp.com: el envío sale
// por la ruta normal y se mueve a SMS con POST /otp/resend {"channel":"sms"},
// que entrega un código nuevo por SMS.
async function enviarSoloSms(celular: string, clientIp: string | undefined, intento: number): Promise<EnvioOtpCom> {
  // Si este navegador ya tiene un envío pendiente (otro toque o "¿No te llegó?"),
  // se mueve ese a SMS en lugar de crear otro.
  const pendiente = await leerOtpId(celular);
  if (pendiente) {
    const movido = await moverASmsConEspera(celular, pendiente);
    if (movido === "espera") return { ok: false, limite: false };
    if (movido) return movido;
  }
  const envio = await enviarUnaVez(celular, clientIp, intento);
  if ("ok" in envio && !envio.ok) return envio;
  if ("ok" in envio && envio.entregadoPor === "sms") return envio;
  const otpId = "noSirve" in envio ? envio.otpId : await leerOtpId(celular);
  if (!otpId) return { ok: false, limite: false };
  // Si no se pudo mover todavía, el envío queda guardado y el siguiente toque lo pasa a SMS.
  if (!("ok" in envio)) await guardarOtpId(celular, otpId);
  const movido = await moverASmsConEspera(celular, otpId);
  return movido && movido !== "espera" ? movido : { ok: false, limite: false };
}

// Justo después de un envío otp.com puede pedir unos segundos de espera (429 con
// Retry-After): se espera dentro del tiempo de la función y se intenta otra vez.
// "espera" = otp.com sigue pidiendo tiempo; null = ese envío ya no se puede mover.
async function moverASmsConEspera(celular: string, otpId: string): Promise<EnvioOtpCom | "espera" | null> {
  const limiteMs = Date.now() + 20_000;
  for (let vuelta = 0; vuelta < 3; vuelta++) {
    const r = await moverASms(celular, otpId);
    if (r.tipo === "ok") return r.envio;
    if (r.tipo !== "espera") return null;
    const esperaMs = (r.segundos + 1) * 1000;
    if (Date.now() + esperaMs + TIMEOUT_ENVIO_MS > limiteMs) return "espera";
    await esperar(esperaMs);
  }
  return "espera";
}

type Movida = { tipo: "ok"; envio: EnvioOtpCom } | { tipo: "espera"; segundos: number } | { tipo: "fallo" };

async function moverASms(celular: string, otpId: string): Promise<Movida> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/resend`, {
      method: "POST",
      headers: encabezados(),
      body: JSON.stringify({ otp_id: otpId, channel: "sms" }),
      signal: AbortSignal.timeout(TIMEOUT_ENVIO_MS),
    });
  } catch (err) {
    console.error("[Enganche] Error de red pasando el envío a SMS con otp.com:", err);
    return { tipo: "fallo" };
  }
  if (res.status === 429) {
    const segundos = Number(res.headers.get("retry-after"));
    console.error(`[Enganche] otp.com pidió esperar ${res.headers.get("retry-after") ?? "?"} s para pasar a SMS.`);
    return { tipo: "espera", segundos: Number.isFinite(segundos) && segundos > 0 ? segundos : 5 };
  }
  if (!res.ok) {
    console.error(`[Enganche] otp.com no pasó el envío a SMS (${res.status}): ${await res.text()}`);
    return { tipo: "fallo" };
  }
  const datos = (await res.json().catch(() => null)) as {
    otp_id?: string;
    channel?: string;
    completion?: string;
    action_url?: string | null;
  } | null;
  if (!datos?.otp_id || datos.completion !== "code" || datos.action_url || datos.channel !== "sms") {
    console.error(`[Enganche] otp.com no dejó el envío en SMS: canal=${datos?.channel ?? "desconocido"}`);
    return { tipo: "fallo" };
  }
  console.log(`[Enganche] otp.com pasó el envío a SMS: otp_id=${datos.otp_id}`);
  await guardarOtpId(celular, datos.otp_id);
  return { tipo: "ok", envio: { ok: true, entregadoPor: "sms" } };
}

// Mueve el envío pendiente de este celular a otro canal (POST /otp/resend).
// null = no se pudo por esta vía (sin envío pendiente, respuesta sin código para
// escribir, etc.) y se intenta el camino anterior.
async function reenviarPorCanal(celular: string, canal: "whatsapp"): Promise<EnvioOtpCom | null> {
  const otpId = await leerOtpId(celular);
  if (!otpId) return null;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/resend`, {
      method: "POST",
      headers: encabezados(),
      body: JSON.stringify({ otp_id: otpId, channel: canal }),
      signal: AbortSignal.timeout(TIMEOUT_ENVIO_MS),
    });
  } catch (err) {
    console.error("[Enganche] Error de red reenviando con otp.com:", err);
    return null;
  }
  if (!res.ok) {
    console.error(`[Enganche] otp.com no reenvió por ${canal} (${res.status}): ${await res.text()}`);
    // 429 = el reenvío cayó dentro de la espera mínima de otp.com.
    return res.status === 429 ? { ok: false, limite: true } : null;
  }
  const datos = (await res.json().catch(() => null)) as {
    otp_id?: string;
    channel?: string;
    completion?: string;
    action_url?: string | null;
  } | null;
  if (!datos?.otp_id || datos.completion !== "code" || datos.action_url) {
    console.error(`[Enganche] otp.com reenvió con una respuesta que no sirve para esta pantalla: ${JSON.stringify(datos)}`);
    return null;
  }
  console.log(`[Enganche] otp.com reenvió: otp_id=${datos.otp_id} canal=${datos.channel ?? "desconocido"}`);
  await guardarOtpId(celular, datos.otp_id);
  return { ok: true, entregadoPor: datos.channel ?? canal };
}

async function enviarUnaVez(
  celular: string,
  clientIp: string | undefined,
  intento: number,
  canalForzado?: "sms" | "whatsapp"
): Promise<EnvioOtpCom | { noSirve: true; otpId?: string }> {
  // Un doble toque en el mismo minuto repite la respuesta en lugar de cobrar dos
  // códigos. Un reenvío ("¿No te llegó?") trae otro número de intento, así que
  // sí sale un SMS nuevo aunque caiga en el mismo minuto.
  const idempotencia = `enganche-login:${celular}:${Math.floor(Date.now() / 60_000)}:${intento}${canalForzado ? `:${canalForzado}` : ""}`;
  const cuerpo: Record<string, string> = { recipient: celular, locale: "es" };
  if (clientIp) cuerpo.client_ip = clientIp;
  if (canalForzado) cuerpo.channel = canalForzado;

  // Un fallo de red o un error 5xx se reintenta una vez: la misma llave de
  // idempotencia evita que se cobren o envíen dos códigos.
  let res: Response | null = null;
  for (let intento = 0; intento < 2; intento++) {
    try {
      res = await fetch(`${API_BASE}/send`, {
        method: "POST",
        headers: encabezados({ "idempotency-key": idempotencia }),
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(TIMEOUT_ENVIO_MS),
      });
      if (res.status < 500) break;
      console.error(`[Enganche] otp.com respondió ${res.status} al enviar (intento ${intento + 1}).`);
    } catch (err) {
      res = null;
      console.error(`[Enganche] Error de red enviando SMS con otp.com (intento ${intento + 1}):`, err);
    }
  }

  if (!res) {
    await alertarAdmins("otp-red", "⚠️ El SMS no está saliendo", "No hay conexión con otp.com. Los usuarios no pueden recibir códigos.");
    return { ok: false, limite: false };
  }

  if (!res.ok) {
    console.error(`[Enganche] otp.com no envió el SMS (${res.status}): ${await res.text()}`);
    // 401/402/403 casi siempre es clave inválida o saldo agotado: bloquea a todos.
    if (res.status === 401 || res.status === 402 || res.status === 403) {
      await alertarAdmins("otp-cuenta", "⚠️ otp.com rechazó el envío", `Error ${res.status}: revisa el saldo y la clave de otp.com. Nadie puede recibir códigos.`);
    } else if (res.status >= 500) {
      await alertarAdmins("otp-servicio", "⚠️ otp.com está fallando", `Error ${res.status} del proveedor de SMS. Los usuarios no reciben códigos.`);
    }
    return { ok: false, limite: res.status === 429 };
  }

  const datos = (await res.json().catch(() => null)) as {
    otp_id?: string;
    channel?: string;
    completion?: string;
    action_url?: string | null;
  } | null;

  // Si el enrutamiento de la cuenta eligió un canal que no entrega un código para
  // escribir (p. ej. WhatsApp por enlace), esta pantalla no puede completarlo.
  if (!datos?.otp_id || datos.completion !== "code" || datos.action_url) {
    console.error(`[Enganche] otp.com devolvió una respuesta que no sirve para esta pantalla: ${JSON.stringify(datos)}`);
    return { noSirve: true, otpId: datos?.otp_id };
  }

  // Sin el celular: solo lo necesario para buscar este envío en el panel de otp.com
  // si alguien dice que el código no le llegó (canal = sms, whatsapp, etc.).
  console.log(`[Enganche] otp.com aceptó el envío: otp_id=${datos.otp_id} canal=${datos.channel ?? "desconocido"}`);
  await guardarOtpId(celular, datos.otp_id);
  return { ok: true, entregadoPor: datos.channel ?? "sms" };
}

export type ResultadoVerificacionOtpCom =
  | { ok: true }
  | { ok: false; razon: "codigo_incorrecto" | "demasiados_intentos" | "expirado" | "error_servicio" };

// null = este celular no tiene un SMS de otp.com pendiente en este navegador
// (se sigue con el código propio de Enganche).
export async function verificarSmsOtpCom(celular: string, codigo: string): Promise<ResultadoVerificacionOtpCom | null> {
  const otpId = await leerOtpId(celular);
  if (!otpId) return null;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/verify`, {
      method: "POST",
      headers: encabezados(),
      body: JSON.stringify({ otp_id: otpId, code: codigo }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error("[Enganche] Error de red verificando con otp.com:", err);
    return { ok: false, razon: "error_servicio" };
  }

  if (res.status === 404) {
    await limpiarOtpComPendiente();
    return { ok: false, razon: "expirado" };
  }
  if (!res.ok) {
    console.error(`[Enganche] otp.com no pudo verificar (${res.status}): ${await res.text()}`);
    return { ok: false, razon: "error_servicio" };
  }

  const datos = (await res.json().catch(() => null)) as { matched?: boolean; status?: string } | null;
  if (datos?.matched === true) {
    await limpiarOtpComPendiente();
    return { ok: true };
  }
  if (datos?.status === "failed") {
    await limpiarOtpComPendiente();
    return { ok: false, razon: "demasiados_intentos" };
  }
  return { ok: false, razon: "codigo_incorrecto" };
}
