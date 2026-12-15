import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";

// Encender o apagar los avisos por WhatsApp de la propia cuenta. Solo cambia
// usuarios.whatsapp_avisos, que lib/whatsapp/enviar.ts revisa antes de cada
// envío. No afecta el código de ingreso ni los avisos push o dentro de la app.
export async function POST(request: Request) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { activo?: unknown } | null;
  if (typeof body?.activo !== "boolean") {
    return NextResponse.json({ ok: false, error: "Falta indicar si quieres los avisos activos." }, { status: 400 });
  }

  await query("update usuarios set whatsapp_avisos = $1 where id = $2", [body.activo, usuarioId]);
  return NextResponse.json({ ok: true, activo: body.activo });
}
