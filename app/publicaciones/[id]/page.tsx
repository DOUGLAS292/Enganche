import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import type { CSSProperties } from "react";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import { query } from "@/lib/db";
import { formatCOP, formatFecha } from "@/lib/format";
import { urlLinkDePago } from "@/lib/wompi";
import { URGENTE_GRATIS_HASTA, solicitudUrgenteEsGratis, urgenteEsGratis, valorUrgenteVigente } from "@/lib/pagos/precioUrgente";
import { contarCreditosDisponibles } from "@/lib/referidos/referidos";
import AccionesAutor from "./AccionesAutor";
import AccionPostulante from "./AccionPostulante";
import AccionesCompletada from "./AccionesCompletada";
import Adjuntos from "./Adjuntos";
import NotasAdicionales from "./NotasAdicionales";
import { adjuntosConfigurados, listarAdjuntos, puedeEditarAdjuntos, puedeVerAdjuntos } from "@/lib/storage/adjuntos";

const NIVEL_ETIQUETA: Record<string, string> = {
  tradicional: "Nivel 1 · Tradicional",
  superior: "Nivel 2 · Superior",
  especializada: "Nivel 3 · Especializada",
};

const ESTADO_ETIQUETA: Record<string, { texto: string; color: string }> = {
  abierta: { texto: "Abierta", color: "#15803d" },
  en_proceso: { texto: "Enganchada", color: "var(--color-azul-suave)" },
  completada: { texto: "Completada", color: "#475569" },
  cancelada: { texto: "Cancelada", color: "#dc2626" },
  expirada: { texto: "Expirada", color: "#a16207" },
};

type Publicacion = {
  id: string;
  tipo_trabajo: string;
  nivel_sistema: string;
  sistema_o_proyecto: string;
  cantidad: string;
  valor_ofertado: number;
  ciudad: string;
  region: string | null;
  estado: string;
  creado_en: string;
  autor_id: string;
  ganador_id: string | null;
  autor_nombre: string;
  autor_rating: number | null;
  autor_trabajos: number;
  autor_verificado: boolean;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  requiere_seguridad: boolean;
  mtr2: string | null;
  lugar_fabricacion: "instalaciones_ofertante" | "taller_postulante" | null;
  notas_adicionales: string | null;
};

const LUGAR_FABRICACION_ETIQUETA: Record<string, string> = {
  instalaciones_ofertante: "En instalaciones del autor",
  taller_postulante: "El postulante debe tener taller propio",
};

type Postulante = {
  postulante_id: string;
  estado: "pendiente" | "elegida" | "rechazada";
  nombre_razon_social: string;
  ciudad: string | null;
  rating_promedio: number | null;
  trabajos_completados: number;
  verificado: boolean;
  chat_abierto: boolean;
  mensajes_nuevos: number;
};

export default async function PublicacionDetalle({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ avisoAdjuntos?: string }>;
}) {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) {
    redirect("/entrar");
  }

  const { id } = await params;
  const result = await query<Publicacion>(
    `select
       p.id, p.tipo_trabajo, p.nivel_sistema, p.sistema_o_proyecto, p.cantidad,
       p.valor_ofertado, p.ciudad, p.region, p.estado, p.creado_en,
       p.autor_id, p.ganador_id, p.fecha_inicio, p.fecha_fin, p.requiere_seguridad, p.mtr2, p.lugar_fabricacion, p.notas_adicionales,
       u.nombre_razon_social as autor_nombre, u.rating_promedio as autor_rating,
       u.trabajos_completados as autor_trabajos, u.verificado as autor_verificado
     from publicaciones p
     join usuarios u on u.id = p.autor_id
     where p.id = $1`,
    [id]
  );

  const publicacion = result.rows[0];
  if (!publicacion) {
    notFound();
  }

  const esAutor = publicacion.autor_id === usuarioId;
  const esGanador = publicacion.ganador_id === usuarioId;

  // Planos y fotos: visibles para todos mientras la oferta está abierta; luego
  // solo para el autor, el elegido y los administradores.
  const esAdmin = Boolean(
    (await query<{ es_admin: boolean }>("select es_admin from usuarios where id = $1", [usuarioId])).rows[0]?.es_admin
  );
  const veAdjuntos = puedeVerAdjuntos(publicacion, usuarioId, esAdmin);
  const adjuntos = veAdjuntos ? await listarAdjuntos(id, esAutor) : [];
  const editaAdjuntos = puedeEditarAdjuntos(publicacion, usuarioId);
  const avisoFalloAdjuntos = esAutor && (await searchParams).avisoAdjuntos === "fallo";

  // Historial de ediciones: lo ven el autor, los administradores y quienes se
  // postularon (se postularon con la información de antes del cambio).
  const cambios = await query<{ id: string; cambios: Record<string, { antes: string | null; despues: string | null }>; creado_en: string }>(
    "select id, cambios, creado_en from publicacion_cambios where publicacion_id = $1 order by creado_en desc limit 20",
    [id]
  );

  let postulantes: Postulante[] = [];
  let miPostulacion: { estado: string; chat_abierto: boolean; mensajes_nuevos: number } | null = null;

  if (esAutor) {
    const r = await query<Postulante>(
      `select
         po.postulante_id, po.estado, u.nombre_razon_social, u.ciudad,
         u.rating_promedio, u.trabajos_completados, u.verificado,
         (cp.postulante_id is not null) as chat_abierto,
         (
           select count(*)::int from mensajes m
           where m.publicacion_id = po.publicacion_id and m.ganador_id = po.postulante_id
             and m.emisor_id != $2 and cp.postulante_id is not null
             and m.creado_en > coalesce(cp.autor_leido_hasta, '-infinity')
         ) as mensajes_nuevos
       from postulaciones po
       join usuarios u on u.id = po.postulante_id
       left join chats_previos cp on cp.publicacion_id = po.publicacion_id and cp.postulante_id = po.postulante_id
       where po.publicacion_id = $1
       order by po.creado_en asc`,
      [id, usuarioId]
    );
    postulantes = r.rows;
  } else if (!esGanador) {
    const r = await query<{ estado: string; chat_abierto: boolean; mensajes_nuevos: number }>(
      `select po.estado,
         (cp.postulante_id is not null) as chat_abierto,
         (
           select count(*)::int from mensajes m
           where m.publicacion_id = po.publicacion_id and m.ganador_id = po.postulante_id
             and m.emisor_id != $2 and cp.postulante_id is not null
             and m.creado_en > coalesce(cp.postulante_leido_hasta, '-infinity')
         ) as mensajes_nuevos
       from postulaciones po
       left join chats_previos cp on cp.publicacion_id = po.publicacion_id and cp.postulante_id = po.postulante_id
       where po.publicacion_id = $1 and po.postulante_id = $2`,
      [id, usuarioId]
    );
    miPostulacion = r.rows[0] ?? null;
  }

  if (!esAutor && (esGanador || miPostulacion)) {
    // Ver el detalle es lo que hace desaparecer el aviso de "fuiste elegido"
    // o "se reabrió la oferta" en el resto de la app.
    await query(
      "update postulaciones set notificado = true where publicacion_id = $1 and postulante_id = $2 and notificado = false",
      [id, usuarioId]
    );
  }

  let comision: { valor_comision: number; estado: string; urlPago: string | null } | null = null;
  let yaCalifique = false;
  let garantias: { id: string; descripcion: string; estado: "abierto" | "atendido" | "no_atendido"; fecha_reporte: string }[] = [];
  let mensajesNuevos = 0;

  const urgenteResult = await query<{ estado: "pendiente" | "confirmada" | "rechazada"; valor: number; wompi_link_id: string | null; creado_en: string }>(
    "select estado, valor, wompi_link_id, creado_en from impulsos_urgentes where publicacion_id = $1",
    [id]
  );
  const urgenteFila = urgenteResult.rows[0] ?? null;
  const urgenteGratisHasta = urgenteEsGratis() ? URGENTE_GRATIS_HASTA : null;
  // Mientras el Urgente sea gratis para todos no se ofrece gastar el premio de referidos.
  const urgentesGratis = esAutor && usuarioId && !urgenteGratisHasta ? await contarCreditosDisponibles(usuarioId, "urgente") : 0;
  const solicitudGratis = urgenteFila ? solicitudUrgenteEsGratis(urgenteFila) : false;
  const urgente = urgenteFila
    ? {
        estado: urgenteFila.estado,
        valor: urgenteFila.valor,
        gratis: solicitudGratis,
        urlPago: urgenteFila.wompi_link_id && !solicitudGratis ? urlLinkDePago(urgenteFila.wompi_link_id) : null,
      }
    : null;

  if ((esAutor || esGanador) && publicacion.ganador_id) {
    const r = await query<{ total: string }>(
      `select count(*) as total
       from mensajes m
       left join mensajes_leidos ml on ml.usuario_id = $2 and ml.publicacion_id = m.publicacion_id
       where m.publicacion_id = $1 and m.ganador_id = $3
         and m.emisor_id != $2 and m.creado_en > coalesce(ml.leido_hasta, '-infinity')`,
      [id, usuarioId, publicacion.ganador_id]
    );
    mensajesNuevos = Number(r.rows[0]?.total ?? 0);
  }

  if ((esAutor || esGanador) && publicacion.estado === "completada") {
    const [rComision, rCalifique, rGarantias] = await Promise.all([
      query<{ valor_comision: number; estado: string; wompi_link_id: string | null }>(
        "select valor_comision, estado, wompi_link_id from comisiones where publicacion_id = $1",
        [id]
      ),
      query("select 1 from calificaciones where publicacion_id = $1 and calificador_id = $2", [id, usuarioId]),
      query<{ id: string; descripcion: string; estado: "abierto" | "atendido" | "no_atendido"; fecha_reporte: string }>(
        "select id, descripcion, estado, fecha_reporte from garantias where publicacion_id = $1 order by fecha_reporte desc",
        [id]
      ),
    ]);
    const comisionFila = rComision.rows[0] ?? null;
    comision = comisionFila
      ? { valor_comision: comisionFila.valor_comision, estado: comisionFila.estado, urlPago: comisionFila.wompi_link_id ? urlLinkDePago(comisionFila.wompi_link_id) : null }
      : null;
    yaCalifique = rCalifique.rows.length > 0;
    garantias = rGarantias.rows;
  }

  const veHistorial = esAutor || esAdmin || Boolean(miPostulacion);
  const editable = esAutor && publicacion.estado === "abierta" && !publicacion.ganador_id;

  const estadoEtiqueta = ESTADO_ETIQUETA[publicacion.estado] ?? { texto: publicacion.estado, color: "#475569" };

  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "32px 20px 80px" }}>
      <Link href="/feed" className="enlace-volver">
        ← Volver a ofertas
      </Link>

      <div style={{ marginTop: 14, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={badgeStyle(publicacion.tipo_trabajo === "instalacion" ? "#1c5079" : "#bd5a26")}>
          {publicacion.tipo_trabajo === "instalacion" ? "Instalación" : "Producción"}
        </span>
        <span className="chip-tecnico" style={{ color: "var(--color-mist)" }}>{NIVEL_ETIQUETA[publicacion.nivel_sistema]}</span>
        <span style={{ fontSize: 12, fontWeight: 700, color: estadoEtiqueta.color }}>{estadoEtiqueta.texto}</span>
        {urgente?.estado === "confirmada" && <span style={badgeStyle("#dc2626")}>🚨 Urgente</span>}
      </div>

      <h1 className="titular" style={{ fontSize: 25, marginBottom: 4, marginTop: 14 }}>{publicacion.sistema_o_proyecto}</h1>
      <p style={{ color: "var(--color-mist)", marginTop: 0 }}>
        {publicacion.ciudad}
        {publicacion.region ? ` · ${publicacion.region}` : ""}
      </p>

      <div className="panel" style={{ marginTop: 16, padding: "14px 16px" }}>
        <Fila
          etiqueta="Cantidad"
          valor={/^\d+$/.test(publicacion.cantidad) ? `${publicacion.cantidad} producto${publicacion.cantidad === "1" ? "" : "s"}` : publicacion.cantidad}
        />
        {publicacion.mtr2 && <Fila etiqueta="Área" valor={`${publicacion.mtr2} m²`} />}
        {publicacion.lugar_fabricacion && (
          <Fila etiqueta="Dónde se fabrica" valor={LUGAR_FABRICACION_ETIQUETA[publicacion.lugar_fabricacion]} />
        )}
        <Fila etiqueta="Valor ofertado" valor={formatCOP(publicacion.valor_ofertado)} destacado />
        <Fila etiqueta="Fecha de inicio" valor={publicacion.fecha_inicio ? formatFecha(publicacion.fecha_inicio) : "Sin definir"} />
        <Fila etiqueta="Fecha de fin" valor={publicacion.fecha_fin ? formatFecha(publicacion.fecha_fin) : "Sin definir"} />
        <p style={{ margin: "0 0 4px", fontSize: 12, color: "var(--color-mist)" }}>
          Son las fechas en que verdaderamente se necesita hacer el trabajo, no la fecha de publicación ni de cierre de la oferta.
        </p>
        <Fila etiqueta="Requiere seguridad social" valor={publicacion.requiere_seguridad ? "Sí" : "No"} />
        <Fila etiqueta="Publicada" valor={formatFecha(publicacion.creado_en)} />
      </div>

      {editable && (
        <Link href={`/publicaciones/${publicacion.id}/editar`} className="boton-linea" style={{ display: "block", marginTop: 16, textAlign: "center", textDecoration: "none" }}>
          ✏️ Editar oferta
        </Link>
      )}

      {veHistorial && cambios.rows.length > 0 && (
        <div className="panel" style={{ marginTop: 16, padding: "14px 16px" }}>
          <p style={{ margin: 0, fontSize: 13, color: "var(--color-mist)" }}>Historial de cambios</p>
          {cambios.rows.map((c) => (
            <div key={c.id} style={{ marginTop: 8, fontSize: 13 }}>
              <span style={{ color: "var(--color-mist)" }}>{formatFecha(c.creado_en)}</span>
              {Object.entries(c.cambios).map(([campo, v]) => (
                <div key={campo}>
                  {ETIQUETA_CAMPO[campo] ?? campo}:{" "}
                  {campo === "notas_adicionales" || campo === "sistema_o_proyecto"
                    ? "actualizado"
                    : `${formatoCambio(campo, v.antes)} → ${formatoCambio(campo, v.despues)}`}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {veAdjuntos && (publicacion.notas_adicionales || (esAutor && publicacion.estado === "abierta" && !publicacion.ganador_id)) && (
        <NotasAdicionales
          publicacionId={publicacion.id}
          notaInicial={publicacion.notas_adicionales}
          puedeEditar={esAutor && publicacion.estado === "abierta" && !publicacion.ganador_id}
        />
      )}

      {veAdjuntos && (
        <Adjuntos
          publicacionId={publicacion.id}
          adjuntosIniciales={adjuntos}
          puedeEditar={editaAdjuntos}
          subidaActiva={adjuntosConfigurados()}
          avisoFallo={avisoFalloAdjuntos}
        />
      )}

      <div className="panel" style={{ marginTop: 16, padding: "14px 16px" }}>
        <p style={{ margin: 0, fontSize: 13, color: "var(--color-mist)" }}>Publicada por</p>
        <Link href={`/perfil/${publicacion.autor_id}`} style={{ display: "block", marginTop: 4, fontSize: 16, fontWeight: 600, color: "var(--color-texto)", textDecoration: "none" }}>
          {publicacion.autor_nombre}
          {publicacion.autor_verificado ? " ✓ verificado" : ""}
        </Link>
        <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--color-mist)" }}>
          {publicacion.autor_trabajos} trabajos completados
          {publicacion.autor_rating ? ` · ★ ${publicacion.autor_rating}` : " · sin calificaciones aún"}
        </p>
      </div>

      {esAutor && (
        <AccionesAutor
          publicacionId={publicacion.id}
          estadoPublicacion={publicacion.estado}
          postulantesIniciales={postulantes}
          mensajesNuevos={mensajesNuevos}
          urgente={urgente}
          valorUrgenteActual={valorUrgenteVigente()}
          urgenteGratisHasta={urgenteGratisHasta}
          urgentesGratis={urgentesGratis}
        />
      )}

      {!esAutor && esGanador && (
        <div className={`panel${mensajesNuevos > 0 ? " alerta" : ""}`} style={{ marginTop: 20, padding: "14px 16px", borderColor: mensajesNuevos > 0 ? undefined : "#15803d" }}>
          <p style={{ margin: 0, fontWeight: 600, color: "#15803d" }}>¡Fuiste elegido para este trabajo!</p>
          <Link href={`/publicaciones/${publicacion.id}/chat`} style={{ color: mensajesNuevos > 0 ? "var(--color-acento-claro)" : "#15803d", textDecoration: "underline", fontSize: 13, fontWeight: mensajesNuevos > 0 ? 700 : 400 }}>
            {mensajesNuevos > 0 ? `🔔 Ir al chat (${mensajesNuevos} nuevo${mensajesNuevos === 1 ? "" : "s"})` : "Ir al chat con quien publicó"}
          </Link>
        </div>
      )}

      {(esAutor || esGanador) && publicacion.estado === "completada" && (
        <AccionesCompletada
          publicacionId={publicacion.id}
          soyAutor={esAutor}
          soyGanador={esGanador}
          comisionInicial={comision}
          yaCalifique={yaCalifique}
          garantiasIniciales={garantias}
        />
      )}

      {!esAutor && !esGanador && (
        <>
          {miPostulacion ? (
            <div style={{ marginTop: 20, padding: "12px 16px", borderRadius: 10, border: "1px dashed var(--color-borde)", color: "var(--color-mist)", fontSize: 13 }}>
              {miPostulacion.estado === "pendiente" && "Ya te postulaste — pendiente de que el autor elija."}
              {miPostulacion.estado === "pendiente" && miPostulacion.chat_abierto && publicacion.estado === "abierta" && (
                <Link
                  href={`/publicaciones/${publicacion.id}/chat`}
                  style={{ display: "block", marginTop: 8, color: "var(--color-acento-claro)", fontWeight: 700, textDecoration: "underline" }}
                >
                  {miPostulacion.mensajes_nuevos > 0
                    ? `🔔 Quien publicó quiere hablar contigo — ${miPostulacion.mensajes_nuevos} mensaje${miPostulacion.mensajes_nuevos === 1 ? "" : "s"} nuevo${miPostulacion.mensajes_nuevos === 1 ? "" : "s"}`
                    : "💬 Quien publicó quiere hablar contigo — ir al chat"}
                </Link>
              )}
              {miPostulacion.estado === "rechazada" && "No fuiste el elegido esta vez."}
            </div>
          ) : publicacion.estado === "abierta" ? (
            <AccionPostulante publicacionId={publicacion.id} />
          ) : (
            <div style={{ marginTop: 20, padding: "12px 16px", borderRadius: 10, border: "1px dashed var(--color-borde)", color: "var(--color-mist)", fontSize: 13 }}>
              Esta oferta ya no está abierta para postularse.
            </div>
          )}
        </>
      )}
    </main>
  );
}

const ETIQUETA_CAMPO: Record<string, string> = {
  sistema_o_proyecto: "Descripción",
  cantidad: "Cantidad",
  mtr2: "Área (m²)",
  valor_ofertado: "Valor ofertado",
  fecha_inicio: "Fecha de inicio",
  fecha_fin: "Fecha de fin",
  lugar_fabricacion: "Dónde se fabrica",
  requiere_seguridad: "Requiere seguridad social",
  notas_adicionales: "Notas adicionales",
};

function formatoCambio(campo: string, valor: string | null): string {
  if (valor == null || valor === "") return "sin definir";
  if (campo === "valor_ofertado") return formatCOP(Number(valor));
  if (campo === "fecha_inicio" || campo === "fecha_fin") return formatFecha(valor);
  if (campo === "requiere_seguridad") return valor === "true" ? "Sí" : "No";
  if (campo === "lugar_fabricacion") return LUGAR_FABRICACION_ETIQUETA[valor] ?? valor;
  return valor;
}

function Fila({ etiqueta, valor, destacado }: { etiqueta: string; valor: string; destacado?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: 14 }}>
      <span style={{ color: "var(--color-mist)" }}>{etiqueta}</span>
      <span style={destacado ? { fontFamily: "var(--font-mono)", color: "var(--color-acento-claro)", fontWeight: 600 } : undefined}>{valor}</span>
    </div>
  );
}

function badgeStyle(color: string): CSSProperties {
  return { fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 5, background: color, color: "#fff" };
}
