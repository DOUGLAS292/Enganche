import { NextResponse, after } from "next/server";
import { query } from "@/lib/db";
import { normalizarCelularCO } from "@/lib/validation/telefono";
import { generarYGuardarOtp, ipExcedioLimite, registrarSolicitudIp } from "@/lib/auth/otp";
import { otpEnModoDesarrollo, puedePedirOtp } from "@/lib/auth/whatsapp";
import { canalesConfigurados, enviarOtp, type CanalOtp } from "@/lib/auth/canales";
import { enviarSmsOtpCom, limpiarOtpComPendiente } from "@/lib/auth/otpcom";
import { isIP } from "node:net";
import { excedioLimite, registrarIntento } from "@/lib/rateLimit";
import { vigilarEntregaSms } from "@/lib/auth/vigilanciaSms";

// Un celular de OTP_SOLO_SMS puede esperar unos segundos a que otp.com deje pasar
// el envío a SMS (ver otpcom.ts).
export const maxDuration = 30;

function obtenerIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  return forwardedFor?.split(",")[0]?.trim() || "desconocida";
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const celular = normalizarCelularCO(body?.celular ?? "");

  if (!celular) {
    return NextResponse.json(
      { ok: false, error: "Ingresa un celular colombiano válido (10 dígitos, empieza en 3)." },
      { status: 400 }
    );
  }

  const configurados = canalesConfigurados();
  if (!puedePedirOtp(celular, configurados.length > 0)) {
    return NextResponse.json(
      { ok: false, error: "El ingreso está en mantenimiento por unas horas. Intenta más tarde." },
      { status: 503 }
    );
  }

  // Con un solo canal activo se usa ese; con varios, el usuario escoge.
  const canalPedido = body?.canal as CanalOtp | undefined;
  const canal: CanalOtp | undefined = canalPedido ?? (configurados.length === 1 ? configurados[0] : undefined);
  if (configurados.length > 0 && (!canal || !configurados.includes(canal))) {
    return NextResponse.json({ ok: false, error: "Escoge cómo quieres recibir el código." }, { status: 400 });
  }

  const ip = obtenerIp(request);
  if (await ipExcedioLimite(ip)) {
    return NextResponse.json(
      { ok: false, error: "Demasiados intentos desde esta conexión. Espera un momento e intenta de nuevo." },
      { status: 429 }
    );
  }
  await registrarSolicitudIp(ip);

  if (canal === "sms") {
    // Cada SMS cuesta dinero: límite por número (frena el abuso contra una persona
    // y el gasto) y tope global por hora (frena el bombardeo con muchas IP).
    if (await excedioLimite("otp_sms_celular", celular, 5, 10 * 60 * 1000)) {
      return NextResponse.json(
        { ok: false, error: "Ya enviamos varios códigos a este número. Espera unos 10 minutos antes de pedir otro; el último que te llegó sigue siendo válido." },
        { status: 429 }
      );
    }
    if (await excedioLimite("otp_sms_global", "todos", 1500, 60 * 60 * 1000)) {
      return NextResponse.json(
        { ok: false, error: "Estamos recibiendo muchas solicitudes. Intenta de nuevo en unos minutos." },
        { status: 503 }
      );
    }
    await registrarIntento("otp_sms_celular", celular);
    await registrarIntento("otp_sms_global", "todos");

    // El código del SMS lo maneja otp.com; se borra cualquier código propio
    // pendiente para que no se confunda con el de WhatsApp.
    await query("delete from otps where celular = $1", [celular]);
    // "intento" distingue un reenvío pedido a propósito de un doble toque.
    const intento = Number.isInteger(body?.intento) && body.intento >= 0 && body.intento < 20 ? body.intento : 0;
    const envio = await enviarSmsOtpCom(celular, isIP(ip) ? ip : undefined, intento, body?.via === "whatsapp" ? "whatsapp" : undefined);
    if (!envio.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: envio.limite
            ? "Ya enviamos varios códigos. Espera unos minutos antes de pedir otro."
            : "No pudimos enviar el SMS ahora. Inténtalo de nuevo en un minuto.",
        },
        { status: envio.limite ? 429 : 502 }
      );
    }
    await query("insert into otp_canal_elegido (canal) values ($1)", [envio.entregadoPor === "whatsapp" ? "whatsapp" : "sms"]);
    // Después de responder: revisa si los SMS se están quedando sin llegar.
    after(vigilarEntregaSms);
    // otp.com puede entregar por SMS o por WhatsApp según sus Rutas: se le dice a la pantalla.
    const entregadoPor = envio.entregadoPor === "whatsapp" ? "whatsapp" : "sms";
    return NextResponse.json({ ok: true, celular, canal, entregadoPor });
  }

  // Un código propio (WhatsApp o desarrollo) reemplaza cualquier SMS pendiente de otp.com.
  await limpiarOtpComPendiente();
  const resultado = await generarYGuardarOtp(celular);
  if ("errorCooldown" in resultado) {
    return NextResponse.json(
      { ok: false, error: "Ya enviamos un código hace poco. Espera un momento antes de pedir otro." },
      { status: 429 }
    );
  }

  if (canal) {
    await enviarOtp(canal, celular, resultado.codigo);
    // Solo el canal y la fecha, para medir la preferencia sin identificar al usuario.
    await query("insert into otp_canal_elegido (canal) values ($1)", [canal]);
  } else {
    // Sin canal activo solo queda el log del servidor (lista blanca o desarrollo).
    console.log(`[Enganche] Sin canal configurado — código OTP para ${celular}: ${resultado.codigo}`);
  }

  return NextResponse.json({
    ok: true,
    celular,
    canal: canal ?? null,
    ...(otpEnModoDesarrollo() ? { codigoDesarrollo: resultado.codigo } : {}),
  });
}
