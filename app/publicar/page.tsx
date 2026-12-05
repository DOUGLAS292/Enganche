import { redirect } from "next/navigation";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import PublicarForm from "./PublicarForm";
import { adjuntosConfigurados } from "@/lib/storage/adjuntos";

export default async function PublicarPage() {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    redirect("/entrar");
  }
  return <PublicarForm adjuntosActivos={adjuntosConfigurados()} />;
}
