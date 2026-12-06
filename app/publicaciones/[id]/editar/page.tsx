import { notFound, redirect } from "next/navigation";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import { query } from "@/lib/db";
import EditarOfertaForm, { type OfertaEditable } from "./EditarOfertaForm";

export default async function EditarOfertaPage({ params }: { params: Promise<{ id: string }> }) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) redirect("/entrar");

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const r = await query<OfertaEditable & { autor_id: string; estado: string; ganador_id: string | null }>(
    `select id, autor_id, estado, ganador_id, tipo_trabajo, sistema_o_proyecto, cantidad, mtr2, valor_ofertado,
            fecha_inicio::text as fecha_inicio, fecha_fin::text as fecha_fin, lugar_fabricacion, requiere_seguridad, notas_adicionales,
            (select count(*)::int from postulaciones po where po.publicacion_id = publicaciones.id and po.estado = 'pendiente') as postulantes
     from publicaciones where id = $1`,
    [id]
  );
  const o = r.rows[0];
  // Solo quien la publicó la ve; para los demás es como si no existiera.
  if (!o || o.autor_id !== usuarioId) notFound();
  // Si ya no es editable, de vuelta al detalle (que explica el estado).
  if (o.estado !== "abierta" || o.ganador_id) redirect(`/publicaciones/${id}`);

  return <EditarOfertaForm oferta={o} />;
}
