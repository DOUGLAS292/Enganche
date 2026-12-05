import { notFound, redirect } from "next/navigation";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import { query } from "@/lib/db";
import { obtenerAccesoChat } from "@/lib/chat/acceso";
import ChatClient from "./ChatClient";

export default async function ChatPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ con?: string }>;
}) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    redirect("/entrar");
  }

  const { id } = await params;
  const { con } = await searchParams;

  const publicacion = await query<{ sistema_o_proyecto: string }>(
    "select sistema_o_proyecto from publicaciones where id = $1",
    [id]
  );
  if (!publicacion.rows[0]) {
    notFound();
  }

  const acceso = await obtenerAccesoChat(id, usuarioId, con);
  if (!acceso) {
    redirect(`/publicaciones/${id}`);
  }

  const contraparte = await query<{ nombre_razon_social: string }>(
    "select nombre_razon_social from usuarios where id = $1",
    [acceso.contraparteId]
  );

  return (
    <ChatClient
      publicacionId={id}
      titulo={publicacion.rows[0].sistema_o_proyecto}
      miId={usuarioId}
      nombreContraparte={contraparte.rows[0]?.nombre_razon_social ?? "Usuario"}
      idContraparte={acceso.contraparteId}
      previo={acceso.previo}
      esAutor={acceso.esAutor}
      con={acceso.esAutor && acceso.previo ? acceso.hiloId : null}
    />
  );
}
