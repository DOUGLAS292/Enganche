import { query } from "@/lib/db";
import { alertarAdmins } from "@/lib/push/alertaAdmin";

// Detecta la falla "silenciosa" del 4-dic-2026: otp.com responde que envió el
// SMS, pero el mensaje nunca llega. En ese caso no hay ningún error que ver;
// la única pista es que la gente pide códigos y nadie alcanza a escribir uno.
//
// Regla: si en las últimas 2 horas al menos 3 celulares distintos pidieron
// código (dándoles 5 minutos para que llegue) y en ese tiempo nadie escribió
// ningún código (ni bueno ni malo), se avisa al administrador por push.
// Máximo un aviso cada 2 horas mientras el problema siga.
const VENTANA = "2 hours";
const MARGEN = "5 minutes";
const MINIMO_CELULARES = 3;
const ESPERA_ENTRE_AVISOS_MS = 2 * 60 * 60 * 1000;

export async function vigilarEntregaSms(): Promise<void> {
  try {
    const { rows } = await query<{ celulares: number; verificaciones: number }>(
      `select
         (select count(distinct clave)::int from rate_limits
           where bucket = 'otp_sms_celular'
             and creado_en > now() - interval '${VENTANA}'
             and creado_en < now() - interval '${MARGEN}') as celulares,
         (select count(*)::int from rate_limits
           where bucket = 'otp_verificar'
             and creado_en > now() - interval '${VENTANA}') as verificaciones`
    );
    const { celulares = 0, verificaciones = 0 } = rows[0] ?? {};
    if (celulares < MINIMO_CELULARES || verificaciones > 0) return;

    console.error(
      `[Enganche] Posible falla de entrega de SMS: ${celulares} celulares pidieron código en 2 h y nadie escribió ninguno.`
    );
    await alertarAdmins(
      "otp-sin-verificar",
      "⚠️ Los códigos SMS no están llegando",
      `${celulares} personas pidieron código en las últimas 2 horas y nadie lo escribió. Revisa el panel de otp.com.`,
      "/admin",
      ESPERA_ENTRE_AVISOS_MS
    );
  } catch (err) {
    console.error("[Enganche] No se pudo revisar la entrega de SMS:", err);
  }
}
