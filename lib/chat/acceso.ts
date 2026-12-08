import { query } from "@/lib/db";

export type AccesoChat = {
  autorId: string;
  // El otro lado del hilo: el elegido, o el postulante con quien el autor
  // habla antes de elegir. Los mensajes se etiquetan con este id.
  hiloId: string;
  contraparteId: string;
  esAutor: boolean;
  previo: boolean; // true = todavía no hay elegido
};

// Quién puede entrar al chat de una oferta, y con quién.
// - Con elegido: solo el autor y el elegido (como siempre).
// - Sin elegido y oferta abierta: el autor entra al hilo de un postulante
//   (conPostulanteId) que tenga el chat abierto; el postulante entra a su
//   propio hilo si el autor lo abrió y su postulación sigue pendiente.
export async function obtenerAccesoChat(
  publicacionId: string,
  usuarioId: string,
  conPostulanteId?: string | null
): Promise<AccesoChat | null> {
  const r = await query<{ autor_id: string; ganador_id: string | null; estado: string }>(
    "select autor_id, ganador_id, estado from publicaciones where id = $1",
    [publicacionId]
  );
  const p = r.rows[0];
  if (!p) return null;

  if (p.ganador_id) {
    if (usuarioId !== p.autor_id && usuarioId !== p.ganador_id) return null;
    const esAutor = usuarioId === p.autor_id;
    return {
      autorId: p.autor_id,
      hiloId: p.ganador_id,
      contraparteId: esAutor ? p.ganador_id : p.autor_id,
      esAutor,
      previo: false,
    };
  }

  if (p.estado !== "abierta") return null;

  const esAutor = usuarioId === p.autor_id;
  const postulanteId = esAutor ? conPostulanteId : usuarioId;
  if (!postulanteId) return null;

  const hilo = await query(
    `select 1
     from chats_previos cp
     join postulaciones po on po.publicacion_id = cp.publicacion_id and po.postulante_id = cp.postulante_id
     where cp.publicacion_id = $1 and cp.postulante_id = $2 and po.estado = 'pendiente'`,
    [publicacionId, postulanteId]
  );
  if (!hilo.rows[0]) return null;

  return {
    autorId: p.autor_id,
    hiloId: postulanteId,
    contraparteId: esAutor ? postulanteId : p.autor_id,
    esAutor,
    previo: true,
  };
}
