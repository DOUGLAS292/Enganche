import { after } from "next/server";
import { query } from "@/lib/db";
import { enviarAvisoUrgenteConfirmado, enviarAvisoOfertaUrgenteCerca } from "@/lib/whatsapp/notificaciones";

const RADIO_AVISO_METROS = 10000;

// Compartida entre la confirmación manual del admin y el webhook de
// Wompi: confirma el impulso y dispara el aviso a los postulantes
// cercanos — el mismo efecto sin importar quién (o qué) confirmó el pago.
// Los avisos salen después de responder: quien aprueba no espera, y un aviso
// que falle no hace ver como fallida una aprobación que sí quedó guardada.
export async function confirmarImpulsoUrgentePorId(impulsoId: string): Promise<boolean> {
  const actualizada = await query<{ publicacion_id: string }>(
    `update impulsos_urgentes
       set estado = 'confirmada', confirmada_en = now()
     where id = $1 and estado != 'confirmada'
     returning publicacion_id`,
    [impulsoId]
  );
  const impulso = actualizada.rows[0];
  if (!impulso) return false;

  after(async () => {
    try {
      await avisarUrgenteConfirmado(impulso.publicacion_id);
    } catch (err) {
      console.error(`[Enganche] No salieron los avisos del Urgente de la publicación ${impulso.publicacion_id}:`, err);
    }
  });
  return true;
}

export async function avisarUrgenteConfirmado(publicacionId: string): Promise<void> {
  const publicacion = await query<{
    autor_id: string;
    tipo_trabajo: string;
    sistema_o_proyecto: string;
    ciudad: string;
  }>(
    "select autor_id, tipo_trabajo, sistema_o_proyecto, ciudad from publicaciones where id = $1",
    [publicacionId]
  );
  const pub = publicacion.rows[0];
  if (!pub) return;

  const autor = await query<{ celular: string }>("select celular from usuarios where id = $1", [pub.autor_id]);
  if (autor.rows[0]) {
    await enviarAvisoUrgenteConfirmado(autor.rows[0].celular, pub.sistema_o_proyecto, publicacionId);
  }

  // Avisa a quienes califican y están cerca: por ubicación si la oferta la
  // tiene guardada, y siempre también por coincidencia de ciudad (igual
  // que el feed) para no dejar fuera a quien no comparte GPS.
  const destinatarios = await query<{ id: string; celular: string }>(
    `select u.id, u.celular
     from usuarios u
     join publicaciones p on p.id = $1
     where u.id != $2
       and (u.ofrece = $3 or u.ofrece = 'ambos')
       and (
         u.ciudad ilike p.ciudad
         or (u.ubicacion is not null and p.ubicacion is not null and ST_DWithin(u.ubicacion, p.ubicacion, $4))
       )`,
    [publicacionId, pub.autor_id, pub.tipo_trabajo, RADIO_AVISO_METROS]
  );
  await enviarAvisoOfertaUrgenteCerca(destinatarios.rows, pub.sistema_o_proyecto, pub.ciudad, publicacionId);
}
