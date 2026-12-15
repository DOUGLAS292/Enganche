import { redirect } from "next/navigation";
import Link from "next/link";
import { obtenerUsuarioIdAdmin } from "@/lib/auth/admin";
import { query } from "@/lib/db";
import { ventanaAbierta } from "@/lib/whatsapp/soporte/bandeja";

export const dynamic = "force-dynamic";

type Conversacion = {
  celular: string;
  nombre: string | null;
  ultimo_texto: string | null;
  ultimo_tipo: string;
  ultimo_entrante: string;
  sin_leer: string;
  pidio_persona: boolean;
};

function hace(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}

export default async function AdminSoporte() {
  if (!(await obtenerUsuarioIdAdmin())) redirect("/");

  const { rows } = await query<Conversacion>(
    `select c.celular, c.ultimo_entrante,
            (select e.nombre from whatsapp_entrantes e where e.celular = c.celular and e.nombre is not null
              order by e.recibido_en desc limit 1) as nombre,
            (select e.texto from whatsapp_entrantes e where e.celular = c.celular order by e.recibido_en desc limit 1) as ultimo_texto,
            (select e.tipo from whatsapp_entrantes e where e.celular = c.celular order by e.recibido_en desc limit 1) as ultimo_tipo,
            (select count(*) from whatsapp_entrantes e
              where e.celular = c.celular and e.creado_en > coalesce(l.leido_hasta, 'epoch'))::text as sin_leer,
            exists (select 1 from whatsapp_soporte_respuestas r
              where r.celular = c.celular and r.pasar_a_humano and r.creado_en > coalesce(l.leido_hasta, 'epoch')) as pidio_persona
       from (select celular, max(recibido_en) as ultimo_entrante from whatsapp_entrantes group by celular) c
       left join whatsapp_soporte_lecturas l on l.celular = c.celular
      order by c.ultimo_entrante desc
      limit 100`
  );

  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "32px 16px 60px" }}>
      <Link href="/admin" className="enlace-volver">← Panel</Link>
      <h1 className="titular" style={{ fontSize: 26, margin: "12px 0 4px" }}>Soporte por WhatsApp</h1>
      <p style={{ color: "var(--color-mist)", fontSize: 13, margin: "0 0 16px" }}>
        Mensajes que llegan a la línea de soporte. Puedes contestar hasta 24 h después del último mensaje de cada persona.
      </p>

      {rows.length === 0 && <p style={{ color: "var(--color-mist)", fontSize: 13 }}>Todavía no ha escrito nadie.</p>}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {rows.map((c) => {
          const sinLeer = Number(c.sin_leer);
          const abierta = ventanaAbierta(new Date(c.ultimo_entrante));
          return (
            <Link
              key={c.celular}
              href={`/admin/soporte/${c.celular.replace(/\D/g, "")}`}
              className="panel"
              style={{ padding: "12px 14px", display: "block", color: "var(--color-texto)", textDecoration: "none" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                <strong style={{ fontSize: 15 }}>
                  {sinLeer > 0 && <span aria-label="sin leer" style={{ color: "#16a34a" }}>● </span>}
                  {c.nombre ?? c.celular}
                </strong>
                <span style={{ fontSize: 11, color: "var(--color-mist)", flexShrink: 0 }}>{hace(c.ultimo_entrante)}</span>
              </div>
              <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--color-mist)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {c.ultimo_texto ?? `(${c.ultimo_tipo})`}
              </p>
              <p style={{ margin: "4px 0 0", fontSize: 11, color: "var(--color-mist-tenue)" }}>
                {c.nombre ? `${c.celular} · ` : ""}
                {sinLeer > 0 ? `${sinLeer} sin leer · ` : ""}
                {c.pidio_persona ? "pide una persona · " : ""}
                {abierta ? "puedes contestar" : "ventana cerrada"}
              </p>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
