import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { obtenerTelefonoVerificado } from "@/lib/auth/session";
import { COOKIE_REFERIDO } from "@/lib/referidos/referidos";
import { normalizarCodigoInvitacion } from "@/lib/referidos/premio";
import RegistroForm from "./RegistroForm";

export default async function RegistroPage({ searchParams }: { searchParams: Promise<{ ref?: string | string[] }> }) {
  const celular = await obtenerTelefonoVerificado();
  if (!celular) {
    redirect("/entrar");
  }
  // Si llegó por un enlace de invitación (cookie) o con ?ref=CODIGO, el
  // código aparece ya escrito en el formulario; la persona lo ve y lo puede
  // corregir o borrar.
  const params = await searchParams;
  const ref = Array.isArray(params.ref) ? params.ref[0] : params.ref;
  const store = await cookies();
  const codigoInicial = normalizarCodigoInvitacion(ref) ?? normalizarCodigoInvitacion(store.get(COOKIE_REFERIDO)?.value) ?? "";
  return <RegistroForm celular={celular} codigoInicial={codigoInicial} />;
}
