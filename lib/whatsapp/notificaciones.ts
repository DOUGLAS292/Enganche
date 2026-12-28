// Avisos automáticos: push (como siempre) + WhatsApp con plantilla "Utility"
// de Meta. El envío por WhatsApp pasa por lib/whatsapp/enviar.ts, que solo
// envía si la plantilla está configurada y aprobada, hay cupo y no se envió
// antes; si algo falla, lo deja en los logs y nunca tumba la acción ni el
// cron. Las plantillas y sus variables de entorno están en plantillas.ts.
import { conLimite } from "@/lib/conLimite";
import { enviarPushACelular, enviarPushAUsuarios } from "@/lib/push/enviar";
import { textoAvisoCalificacion } from "@/lib/reglas/avisosCierre";
import { avisoWhatsAppDisponible, enviarAvisoWhatsApp } from "./enviar";

const DIA_MS = 24 * 60 * 60 * 1000;
// Avisos masivos por WhatsApp a la vez: cada uno hace varias consultas, y el
// pool tiene 5 conexiones que también usa el resto de la app.
const WHATSAPP_MASIVO_A_LA_VEZ = 2;

export async function enviarAvisoExpiracion(
  celular: string,
  sistemaOProyecto: string,
  diasInactiva: number,
  publicacionId: string
): Promise<void> {
  await enviarPushACelular(celular, {
    titulo: "Tu oferta está por vencer",
    cuerpo: `"${sistemaOProyecto}" lleva ${diasInactiva} días sin postulantes nuevos. Renuévala para que siga visible.`,
    url: "/mis-publicaciones",
    tag: "expiracion",
  });
  await enviarAvisoWhatsApp({
    aviso: "oferta_por_vencer",
    celular,
    parametros: [sistemaOProyecto, String(diasInactiva)],
    clave: [publicacionId],
    ventanaMs: DIA_MS,
  });
}

export async function enviarAvisoPostulantesPendientes(
  celular: string,
  sistemaOProyecto: string,
  diasEsperando: number,
  postulantesPendientes: number,
  publicacionId: string
): Promise<void> {
  await enviarPushACelular(celular, {
    titulo: "Tienes postulantes esperando",
    cuerpo: `"${sistemaOProyecto}" tiene ${postulantesPendientes} postulante(s) hace ${diasEsperando} días. Elige con quién trabajar.`,
    url: "/mis-publicaciones",
    tag: "postulantes-pendientes",
  });
  await enviarAvisoWhatsApp({
    aviso: "postulantes_esperando",
    celular,
    parametros: [sistemaOProyecto, String(diasEsperando), String(postulantesPendientes)],
    clave: [publicacionId],
    ventanaMs: DIA_MS,
  });
}

export async function enviarAvisoComisionPendiente(
  celular: string,
  sistemaOProyecto: string,
  valorComision: string,
  publicacionId: string
): Promise<void> {
  const entregados = await enviarPushACelular(celular, {
    titulo: "Comisión pendiente",
    cuerpo: `Debes ${valorComision} de comisión por "${sistemaOProyecto}". Márcala como pagada desde la app.`,
    url: "/",
    tag: "comision",
  });
  if (entregados === 0) {
    console.warn(`[Enganche] La comisión pendiente de "${sistemaOProyecto}" no llegó por push (sin avisos activados). Queda visible en el inicio de la app.`);
  }
  await enviarAvisoWhatsApp({
    aviso: "comision_pendiente",
    celular,
    parametros: [sistemaOProyecto, valorComision],
    clave: [publicacionId],
  });
}

export async function enviarAvisoSolicitudUrgente(
  celular: string,
  sistemaOProyecto: string,
  valor: string,
  impulsoId: string
): Promise<void> {
  const entregados = await enviarPushACelular(celular, {
    titulo: "Solicitud de Urgente",
    cuerpo: `"${sistemaOProyecto}" pidió activar Urgente por ${valor}. Revisa el panel admin.`,
    url: "/admin",
    tag: "solicitud-urgente",
  });
  const porWhatsApp = await enviarAvisoWhatsApp({
    aviso: "solicitud_urgente",
    celular,
    parametros: [sistemaOProyecto, valor],
    clave: [impulsoId],
  });
  if (entregados === 0 && porWhatsApp !== "enviado") {
    // Ni push ni WhatsApp: que quede visible en los registros.
    console.error(`[Enganche] ALERTA: la solicitud de Urgente de "${sistemaOProyecto}" no le llegó a un admin ni por push ni por WhatsApp. Revisa el panel admin.`);
  }
}

export async function enviarAvisoUrgenteConfirmado(
  celular: string,
  sistemaOProyecto: string,
  publicacionId: string
): Promise<void> {
  await enviarPushACelular(celular, {
    titulo: "Tu oferta ya es Urgente ⚡",
    cuerpo: `"${sistemaOProyecto}" ya está destacada como urgente y avisamos a quienes están cerca.`,
    url: "/mis-publicaciones",
    tag: "urgente-confirmado",
  });
  await enviarAvisoWhatsApp({
    aviso: "urgente_confirmado",
    celular,
    parametros: [sistemaOProyecto],
    clave: [publicacionId],
  });
}

// Aviso masivo: puede ir a cientos de personas (ver enviarPushAUsuarios).
export async function enviarAvisoOfertaUrgenteCerca(
  destinatarios: { id: string; celular: string }[],
  sistemaOProyecto: string,
  ciudad: string,
  publicacionId: string
): Promise<void> {
  const push = await enviarPushAUsuarios(
    destinatarios.map((d) => d.id),
    {
      titulo: "⚡ Oferta urgente cerca de ti",
      cuerpo: `"${sistemaOProyecto}" en ${ciudad} necesita a alguien ya.`,
      url: "/feed",
      tag: "urgente-cerca",
    }
  );
  console.info(
    `[Enganche] Urgente ${publicacionId}: ${destinatarios.length} personas cerca, ${push.dispositivos} dispositivos con avisos activos, ${push.entregados} entregados.`
  );
  if (destinatarios.length === 0 || !(await avisoWhatsAppDisponible("oferta_urgente_cerca"))) return;
  await conLimite(destinatarios, WHATSAPP_MASIVO_A_LA_VEZ, (d) =>
    enviarAvisoWhatsApp({
      aviso: "oferta_urgente_cerca",
      celular: d.celular,
      parametros: [sistemaOProyecto, ciudad],
      clave: [publicacionId],
    })
  );
}

export async function enviarAvisoComisionRechazada(
  celular: string,
  sistemaOProyecto: string,
  valorComision: string,
  comisionId: string
): Promise<void> {
  await enviarPushACelular(celular, {
    titulo: "Pago de comisión no confirmado",
    cuerpo: `No pudimos confirmar el pago de ${valorComision} por "${sistemaOProyecto}". Revísalo en la app.`,
    url: "/",
    tag: "comision-rechazada",
  });
  await enviarAvisoWhatsApp({
    aviso: "comision_rechazada",
    celular,
    parametros: [sistemaOProyecto, valorComision],
    clave: [comisionId],
    ventanaMs: DIA_MS,
  });
}

// Avisos nuevos por WhatsApp para eventos que hasta ahora eran solo push.
// El push lo sigue enviando cada ruta como antes; esto solo agrega WhatsApp.

// A quien publicó: alguien se postuló. Máximo un WhatsApp por oferta cada
// 6 horas, aunque lleguen muchas postulaciones seguidas.
export async function enviarWhatsAppNuevaPostulacion(autorId: string, sistemaOProyecto: string, publicacionId: string): Promise<void> {
  await enviarAvisoWhatsApp({
    aviso: "nueva_postulacion",
    usuarioId: autorId,
    parametros: [sistemaOProyecto],
    clave: [publicacionId],
    ventanaMs: 6 * 60 * 60 * 1000,
  });
}

// Al postulante elegido. Una vez por oferta (si la reabren y lo eligen de
// nuevo el mismo día, no se repite).
export async function enviarWhatsAppFuisteElegido(postulanteId: string, sistemaOProyecto: string, publicacionId: string): Promise<void> {
  await enviarAvisoWhatsApp({
    aviso: "fuiste_elegido",
    usuarioId: postulanteId,
    parametros: [sistemaOProyecto],
    clave: [publicacionId],
    ventanaMs: DIA_MS,
  });
}

// Mensaje nuevo en un chat: como máximo un WhatsApp por conversación cada
// 2 horas, para no llenar de avisos a quien chatea activamente. Nunca
// incluye el texto del mensaje.
export async function enviarWhatsAppMensajeNuevo(destinatarioId: string, publicacionId: string, hiloId: string): Promise<void> {
  await enviarAvisoWhatsApp({
    aviso: "mensaje_nuevo",
    usuarioId: destinatarioId,
    parametros: [],
    clave: [publicacionId, hiloId],
    ventanaMs: 2 * 60 * 60 * 1000,
  });
}

// Avisos del cierre y la calificación: solo push (no hay plantilla de WhatsApp
// para esto todavía). Un aviso fallido nunca debe tumbar la acción que lo originó.
export async function enviarAvisoTrabajoCompletado(
  celular: string,
  sistemaOProyecto: string,
  publicacionId: string
): Promise<void> {
  try {
    await enviarPushACelular(celular, {
      titulo: "Trabajo cerrado: califícalo",
      cuerpo: `"${sistemaOProyecto}" fue marcado como completado. Entra y califica cómo te fue.`,
      url: `/publicaciones/${publicacionId}`,
      tag: `completado-${publicacionId}`,
    });
  } catch (err) {
    console.error("[Enganche] No se pudo enviar el aviso de trabajo completado:", err);
  }
}

export async function enviarAvisoCalificacionRecibida(
  celular: string,
  sistemaOProyecto: string,
  publicacionId: string,
  estrellas: number,
  yaCalificoDeVuelta: boolean
): Promise<void> {
  try {
    await enviarPushACelular(celular, {
      ...textoAvisoCalificacion(estrellas, sistemaOProyecto, yaCalificoDeVuelta),
      url: `/publicaciones/${publicacionId}`,
      tag: `calificacion-${publicacionId}`,
    });
  } catch (err) {
    console.error("[Enganche] No se pudo enviar el aviso de calificación recibida:", err);
  }
}
