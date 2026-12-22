import { enviarOtpWhatsApp, whatsappPublico } from "@/lib/auth/whatsapp";
import { otpComConfigurado } from "@/lib/auth/otpcom";

export type CanalOtp = "whatsapp" | "sms";

// Un canal aparece en la pantalla solo si sus credenciales están configuradas.
// WhatsApp en modo prueba (WHATSAPP_OTP_SOLO_PARA) no aparece: solo lo reciben
// los números de esa lista, sin importar lo que escojan (ver solicitar/route.ts).
export function canalesConfigurados(): CanalOtp[] {
  const canales: CanalOtp[] = [];
  if (whatsappPublico()) canales.push("whatsapp");
  if (smsConfigurado()) canales.push("sms");
  return canales;
}

// WhatsApp usa el código propio de Enganche. El SMS usa otp.com (ver otpcom.ts),
// que genera, envía y valida el código por su cuenta.
export function smsConfigurado(): boolean {
  return otpComConfigurado();
}

export async function enviarOtp(canal: CanalOtp, celular: string, codigo: string): Promise<void> {
  if (canal === "whatsapp") {
    await enviarOtpWhatsApp(celular, codigo);
    return;
  }
  throw new Error("El SMS se envía con enviarSmsOtpCom");
}
