import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { obtenerUsuarioIdAdmin } from "@/lib/auth/admin";
import { query } from "@/lib/db";
import { celularDesdeRuta, horasPausaHumana, pausaHumanaActiva, tiempoRestanteVentana } from "@/lib/whatsapp/soporte/bandeja";
import ResponderSoporte from "./ResponderSoporte";

export const dynamic = "force-dynamic";

type Mensaje = { lado: "cliente" | "ia" | "humano"; texto: string | null; tipo: string | null; en: string; pasar_a_humano: boolean };

const ESTILO_LADO: Record<Mensaje["lado"], { fondo: string; alinear: "flex-start" | "flex-end"; etiqueta: string }> = {
  cliente: { fondo: "var(--color-superficie-2)", alinear: "flex-start", etiqueta: "" },
  ia: { fondo: "#e0f2fe", alinear: "flex-end", etiqueta: "Asistente" },
  humano: { fondo: "#dcfce7", alinear: "flex-end", etiqueta: "Tú" },
};

function hora(iso: string): string {
  return new Date(iso).toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default async function ConversacionSoporte({ params }: { params: Promise<{ celular: string }> }) {
  if (!(await obtenerUsuarioIdAdmin())) redirect("/");
  const celular = celularDesdeRuta((await params).celular);
  if (!celular) notFound();

  const { rows } = await query<Mensaje>(
    `select * from (
       select 'cliente' as lado, texto, tipo, recibido_en as en, false as pasar_a_humano
         from whatsapp_entrantes where celular = $1
       union all
       select origen as lado, texto, null as tipo, creado_en as en, pasar_a_humano
         from whatsapp_soporte_respuestas where celular = $1
     ) h order by en desc limit 200`,
    [celular]
  );
  if (rows.length === 0) notFound();
  const mensajes = [...rows].reverse();

  const datos = await query<{ nombre: string | null; ultimo: string }>(
    `select (select nombre from whatsapp_entrantes where celular = $1 and nombre is not null order by recibido_en desc limit 1) as nombre,
            (select max(recibido_en) from whatsapp_entrantes where celular = $1) as ultimo`,
    [celular]
  );
  const nombre = datos.rows[0]?.nombre ?? null;
  const ultimoEntrante = datos.rows[0]?.ultimo ? new Date(datos.rows[0].ultimo) : null;
  const restante = tiempoRestanteVentana(ultimoEntrante);

  const ultimaHumana = [...rows].find((m) => m.lado === "humano");
  const pausa = pausaHumanaActiva(ultimaHumana ? new Date(ultimaHumana.en) : null, horasPausaHumana(process.env));

  // Abrir la conversación la marca como leída.
  await query(
    `insert into whatsapp_soporte_lecturas (celular, leido_hasta) values ($1, now())
     on conflict (celular) do update set leido_hasta = now()`,
    [celular]
  );

  const digitos = celular.replace(/\D/g, "");

  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "24px 16px 40px" }}>
      <Link href="/admin/soporte" className="enlace-volver">← Soporte</Link>
      <h1 className="titular" style={{ fontSize: 22, margin: "10px 0 2px" }}>{nombre ?? celular}</h1>
      <p style={{ color: "var(--color-mist)", fontSize: 12, margin: "0 0 14px" }}>
        {nombre ? `${celular} · ` : ""}
        {pausa ? `el asistente no contesta esta conversación por ${horasPausaHumana(process.env)} h desde tu última respuesta` : "conversación de soporte"}
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {mensajes.map((m, i) => {
          const estilo = ESTILO_LADO[m.lado] ?? ESTILO_LADO.cliente;
          return (
            <div key={i} style={{ alignSelf: estilo.alinear, maxWidth: "85%", background: estilo.fondo, borderRadius: 12, padding: "8px 11px" }}>
              {estilo.etiqueta && (
                <p style={{ margin: "0 0 2px", fontSize: 10, fontWeight: 700, color: "var(--color-mist)" }}>{estilo.etiqueta}</p>
              )}
              <p style={{ margin: 0, fontSize: 14, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                {m.texto ?? `(${m.tipo ?? "mensaje"} sin texto: ábrelo desde el WhatsApp de la persona si hace falta)`}
              </p>
              <p style={{ margin: "3px 0 0", fontSize: 10, color: "var(--color-mist-tenue)", textAlign: "right" }}>
                {hora(m.en)}
                {m.pasar_a_humano ? " · pidió una persona" : ""}
              </p>
            </div>
          );
        })}
      </div>

      {restante ? (
        <ResponderSoporte celular={digitos} restante={restante} />
      ) : (
        <div className="panel" style={{ marginTop: 16, padding: "12px 14px", fontSize: 13 }}>
          <strong>Ventana cerrada.</strong> Pasaron más de 24 h desde su último mensaje y Meta no deja contestar desde aquí.
          Puedes escribirle desde tu WhatsApp:{" "}
          <a href={`https://wa.me/${digitos}`} target="_blank" rel="noopener noreferrer">abrir chat</a>.
        </div>
      )}
    </main>
  );
}
