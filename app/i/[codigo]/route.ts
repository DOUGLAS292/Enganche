import { NextResponse } from "next/server";
import { normalizarCodigoInvitacion } from "@/lib/referidos/premio";
import { COOKIE_REFERIDO, COOKIE_REFERIDO_MAX_AGE_SEG } from "@/lib/referidos/referidos";

// Enlace de invitación: enganchecolombia.com/i/CODIGO. Guarda el código en
// una cookie por 30 días y manda a la página de inicio; si la persona se
// registra en ese tiempo, queda anotada como referida de quien la invitó.
export async function GET(request: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const respuesta = NextResponse.redirect(new URL("/", request.url));
  const limpio = normalizarCodigoInvitacion(codigo);
  if (limpio) {
    // Una línea por visita al enlace, para poder medir cuántas invitaciones
    // se abren (el código no es un dato personal).
    console.info(`[Enganche] referido: visita al enlace de invitación ${limpio}`);
    respuesta.cookies.set(COOKIE_REFERIDO, limpio, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: COOKIE_REFERIDO_MAX_AGE_SEG,
    });
  }
  return respuesta;
}
