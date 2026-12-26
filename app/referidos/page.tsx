import { redirect } from "next/navigation";
import Link from "next/link";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import { resumenReferidos } from "@/lib/referidos/referidos";
import { NOMBRE_PREMIO, PREMIO_POR_REFERIDO, enlaceInvitacion, mensajeParaCompartir, textoPremios } from "@/lib/referidos/premio";
import { URGENTE_GRATIS_HASTA, urgenteEsGratis } from "@/lib/pagos/precioUrgente";
import CompartirEnlace from "./CompartirEnlace";

export default async function ReferidosPage() {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    redirect("/entrar");
  }

  const resumen = await resumenReferidos(usuarioId);
  const premio = NOMBRE_PREMIO[PREMIO_POR_REFERIDO].uno;

  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: "32px 20px 80px" }}>
      <Link href="/" className="enlace-volver">
        ← Inicio
      </Link>
      <h1 className="titular" style={{ fontSize: 26, marginTop: 14, fontWeight: 700 }}>Invita y gana</h1>
      <p style={{ color: "var(--color-mist)", marginTop: 6 }}>
        Publica un trabajo nuevo de producción o de instalación e invita a otros ventaneros con tu enlace. Cuando uno de
        ellos se registre y suba su foto de perfil, ganas una {premio}. Es un solo premio por usuario, así invites a varios.
      </p>

      <div className="panel" style={{ marginTop: 18, padding: "16px" }}>
        <p style={{ fontSize: 13, color: "var(--color-mist)" }}>Tu enlace de invitación</p>
        <p style={{ fontFamily: "var(--font-mono)", fontSize: 15, marginTop: 4, wordBreak: "break-all" }}>
          {enlaceInvitacion(resumen.codigo)}
        </p>
        <CompartirEnlace enlace={enlaceInvitacion(resumen.codigo)} mensaje={mensajeParaCompartir(resumen.codigo)} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginTop: 14 }}>
        <Cifra valor={resumen.invitados} etiqueta="Se registraron con tu enlace" />
        <Cifra valor={resumen.cumplidos} etiqueta="Completaron su perfil" />
        <Cifra valor={resumen.creditosDisponibles} etiqueta="Premio por usar" />
      </div>

      {resumen.creditosDisponibles > 0 && (
        <p className="panel" style={{ marginTop: 14, padding: "12px 16px", fontSize: 14 }}>
          🎁 Tienes {textoPremios(resumen.creditosDisponibles)}.{" "}
          {urgenteEsGratis() ? (
            <>
              Te la guardamos: hasta el {URGENTE_GRATIS_HASTA} el Urgente es gratis para todos, así que no la gastas todavía.
            </>
          ) : (
            <>
              Úsala en{" "}
              <Link href="/mis-publicaciones" style={{ color: "var(--color-azul-suave)" }}>
                Mis publicaciones
              </Link>
              : abre una oferta abierta y toca &quot;Marcar como urgente gratis&quot;.
            </>
          )}
        </p>
      )}

      <h2 style={{ fontSize: 17, fontWeight: 700, marginTop: 26 }}>Cómo funciona</h2>
      <ol style={{ marginTop: 8, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6, fontSize: 14 }}>
        <li>Comparte tu enlace con otros ventaneros, por WhatsApp o como quieras.</li>
        <li>Tu colega se registra en Enganche entrando por ese enlace.</li>
        <li>Tu colega sube su foto de perfil.</li>
        <li>
          Si tú publicaste al menos un trabajo nuevo de producción o de instalación desde el 15 de diciembre de 2026, ganas
          una {premio}. Si aún no lo has hecho, la ganas apenas publiques ese trabajo. Las ofertas publicadas antes de esa
          fecha no cuentan.
        </li>
        <li>
          Con una publicación urgente, avisamos por WhatsApp a quienes están cerca y tu oferta sale de primera en el
          feed por 48 horas.
        </li>
      </ol>
      <p style={{ fontSize: 12.5, color: "var(--color-mist)", marginTop: 14 }}>
        El premio es uno solo por usuario: una publicación urgente, sin importar cuántos colegas se registren con tu enlace. No cuenta
        registrarse uno mismo ni cuentas repetidas.
      </p>
    </main>
  );
}

function Cifra({ valor, etiqueta }: { valor: number; etiqueta: string }) {
  return (
    <div className="panel" style={{ padding: "12px 10px", textAlign: "center" }}>
      <div style={{ fontSize: 24, fontWeight: 700, fontFamily: "var(--font-mono)" }}>{valor}</div>
      <div style={{ fontSize: 11.5, color: "var(--color-mist)", marginTop: 2 }}>{etiqueta}</div>
    </div>
  );
}
