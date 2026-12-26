import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import { enviarAvisoSolicitudUrgente } from "@/lib/whatsapp/notificaciones";
import { formatCOP } from "@/lib/format";
import { crearLinkDePago } from "@/lib/wompi";
import { urgenteEsGratis, valorUrgenteVigente } from "@/lib/pagos/precioUrgente";
import { confirmarImpulsoUrgentePorId } from "@/lib/pagos/urgente";
import { marcarUrgenteConCredito } from "@/lib/referidos/referidos";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    return NextResponse.json({ ok: false, error: "No autenticado." }, { status: 401 });
  }
  const { id } = await params;

  const publicacion = await query<{ autor_id: string; estado: string; sistema_o_proyecto: string }>(
    "select autor_id, estado, sistema_o_proyecto from publicaciones where id = $1",
    [id]
  );
  const fila = publicacion.rows[0];
  if (!fila || fila.autor_id !== usuarioId) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });
  }
  if (fila.estado !== "abierta") {
    return NextResponse.json({ ok: false, error: "Solo puedes marcar como urgente una oferta abierta." }, { status: 400 });
  }

  // Urgente gratis con un premio de referidos: se confirma de una vez, sin
  // link de pago ni aviso al admin, y se avisa a los cercanos igual que un
  // urgente pagado. Mientras el Urgente sea gratis para todos, el premio no se
  // gasta: la solicitud sigue el camino normal y el crédito queda guardado.
  const gratis = urgenteEsGratis();
  const body = await request.json().catch(() => null);
  if (body?.usarCredito === true && !gratis) {
    const resultado = await marcarUrgenteConCredito(id, usuarioId);
    if (!resultado.ok) {
      const error =
        resultado.motivo === "sin_credito"
          ? "No tienes publicaciones urgentes gratis disponibles."
          : "Ya hay una solicitud de urgente para esta oferta.";
      return NextResponse.json({ ok: false, error }, { status: 409 });
    }
    await confirmarImpulsoUrgentePorId(resultado.impulsoId);
    return NextResponse.json({ ok: true, valor: 0 });
  }

  const valorUrgente = valorUrgenteVigente();

  const creado = await query<{ id: string }>(
    `insert into impulsos_urgentes (publicacion_id, solicitado_por_id, valor)
     values ($1, $2, $3)
     on conflict (publicacion_id) do nothing
     returning id`,
    [id, usuarioId, valorUrgente]
  );
  if (!creado.rows[0]) {
    return NextResponse.json({ ok: false, error: "Ya hay una solicitud de urgente para esta oferta." }, { status: 409 });
  }

  // Gratis: sin link de Wompi. Queda pendiente hasta que el admin la apruebe en
  // el panel, y ahí se avisa a los cercanos.
  if (!gratis) {
    const linkId = await crearLinkDePago({
      nombre: `Urgente Enganche - ${fila.sistema_o_proyecto}`,
      montoEnCentavos: valorUrgente * 100,
    });
    if (linkId) {
      await query("update impulsos_urgentes set wompi_link_id = $1 where id = $2", [linkId, creado.rows[0].id]);
    }
  }

  const admins = await query<{ celular: string }>("select celular from usuarios where es_admin = true");
  await Promise.all(
    admins.rows.map((admin) => enviarAvisoSolicitudUrgente(admin.celular, fila.sistema_o_proyecto, gratis ? "$0 (gratis)" : formatCOP(valorUrgente), creado.rows[0].id))
  );

  return NextResponse.json({ ok: true, valor: valorUrgente });
}
