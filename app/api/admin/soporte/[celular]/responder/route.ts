import { NextResponse } from "next/server";
import { obtenerUsuarioIdAdmin } from "@/lib/auth/admin";
import { query } from "@/lib/db";
import { celularDesdeRuta, validarTextoRespuesta, ventanaAbierta } from "@/lib/whatsapp/soporte/bandeja";
import { enviarTextoWhatsApp } from "@/lib/whatsapp/soporte/enviarTexto";

// El admin contesta una conversación de soporte desde /admin/soporte. El
// mensaje sale por la API de WhatsApp desde la línea de soporte.
export async function POST(request: Request, { params }: { params: Promise<{ celular: string }> }) {
  const adminId = await obtenerUsuarioIdAdmin();
  if (!adminId) return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });

  const celular = celularDesdeRuta((await params).celular);
  if (!celular) return NextResponse.json({ ok: false, error: "Número no válido." }, { status: 400 });

  const cuerpo = (await request.json().catch(() => ({}))) as { texto?: unknown };
  const texto = validarTextoRespuesta(cuerpo.texto);
  if (!texto) return NextResponse.json({ ok: false, error: "Escribe un mensaje (máximo 4.096 caracteres)." }, { status: 400 });

  const ultimo = await query<{ ultimo: string | null }>(
    "select max(recibido_en) as ultimo from whatsapp_entrantes where celular = $1",
    [celular]
  );
  const ultimoEntrante = ultimo.rows[0]?.ultimo ? new Date(ultimo.rows[0].ultimo) : null;
  if (!ventanaAbierta(ultimoEntrante)) {
    return NextResponse.json(
      { ok: false, error: "Pasaron más de 24 h desde su último mensaje: Meta no deja contestar desde aquí. Escríbele desde tu WhatsApp." },
      { status: 409 }
    );
  }

  const wamid = await enviarTextoWhatsApp(celular, texto, { fetch, env: process.env });
  if (wamid === null) {
    return NextResponse.json({ ok: false, error: "WhatsApp no aceptó el mensaje. Intenta de nuevo en un momento." }, { status: 502 });
  }

  await query(
    `insert into whatsapp_soporte_respuestas (celular, texto, wamid, origen, admin_id)
     values ($1, $2, $3, 'humano', $4)`,
    [celular, texto, wamid || null, adminId]
  );
  await query("update whatsapp_entrantes set atendido = true where celular = $1 and atendido = false", [celular]);
  await query(
    `insert into whatsapp_soporte_lecturas (celular, leido_hasta) values ($1, now())
     on conflict (celular) do update set leido_hasta = now()`,
    [celular]
  );

  return NextResponse.json({ ok: true });
}
