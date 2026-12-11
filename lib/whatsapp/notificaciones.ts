// Avisos automáticos por WhatsApp — mismo patrón que el OTP de
// lib/auth/whatsapp.ts, pero con plantillas distintas: estas son
// categoría "Utility" en Meta Business Manager, no "Authentication" (esa
// sigue reservada solo para el código de acceso). Mientras una plantilla
// no exista o no esté aprobada, el aviso se registra en la consola del
// servidor — nunca debe tumbar el cron por esto, por eso no relanza el
// error si falla el envío real.
import { enviarPushACelular } from "@/lib/push/enviar";
import { textoAvisoCalificacion } from "@/lib/reglas/avisosCierre";

const GRAPH_VERSION = "v21.0";

async function enviarPlantillaUtilidad(
  celular: string,
  template: string | undefined,
  templateLang: string,
  parametrosTexto: string[],
  registroDesarrollo: string
): Promise<void> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneNumberId || !template) {
    console.log(`[Enganche] ${registroDesarrollo}`);
    return;
  }

  const destino = celular.replace("+", "");

  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: destino,
        type: "template",
        template: {
          name: template,
          language: { code: templateLang },
          components: [
            {
              type: "body",
              parameters: parametrosTexto.map((text) => ({ type: "text", text })),
            },
          ],
        },
      }),
    });

    if (!res.ok) {
      const detalle = await res.text();
      console.error(`[Enganche] Falló el envío por WhatsApp (${res.status}): ${detalle}`);
    }
  } catch (err) {
    // Un aviso fallido no debe interrumpir el resto del lote del cron.
    console.error("[Enganche] Error de red enviando aviso por WhatsApp:", err);
  }
}

export async function enviarAvisoExpiracion(
  celular: string,
  sistemaOProyecto: string,
  diasInactiva: number
): Promise<void> {
  await enviarPushACelular(celular, {
    titulo: "Tu oferta está por vencer",
    cuerpo: `"${sistemaOProyecto}" lleva ${diasInactiva} días sin postulantes nuevos. Renuévala para que siga visible.`,
    url: "/mis-publicaciones",
    tag: "expiracion",
  });
  await enviarPlantillaUtilidad(
    celular,
    process.env.WHATSAPP_AVISO_EXPIRACION_TEMPLATE,
    process.env.WHATSAPP_AVISO_EXPIRACION_TEMPLATE_LANG || "es",
    [sistemaOProyecto, String(diasInactiva)],
    `Aviso de expiración (WhatsApp no configurado) para ${celular}: "${sistemaOProyecto}" lleva ${diasInactiva} días sin postulantes nuevos.`
  );
}

export async function enviarAvisoPostulantesPendientes(
  celular: string,
  sistemaOProyecto: string,
  diasEsperando: number,
  postulantesPendientes: number
): Promise<void> {
  await enviarPushACelular(celular, {
    titulo: "Tienes postulantes esperando",
    cuerpo: `"${sistemaOProyecto}" tiene ${postulantesPendientes} postulante(s) hace ${diasEsperando} días. Elige con quién trabajar.`,
    url: "/mis-publicaciones",
    tag: "postulantes-pendientes",
  });
  await enviarPlantillaUtilidad(
    celular,
    process.env.WHATSAPP_AVISO_POSTULANTES_TEMPLATE,
    process.env.WHATSAPP_AVISO_POSTULANTES_TEMPLATE_LANG || "es",
    [sistemaOProyecto, String(diasEsperando), String(postulantesPendientes)],
    `Aviso de postulantes esperando (WhatsApp no configurado) para ${celular}: "${sistemaOProyecto}" tiene ${postulantesPendientes} postulante(s) hace ${diasEsperando} días sin que elijas a nadie.`
  );
}

export async function enviarAvisoComisionPendiente(
  celular: string,
  sistemaOProyecto: string,
  valorComision: string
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
  await enviarPlantillaUtilidad(
    celular,
    process.env.WHATSAPP_AVISO_COMISION_PENDIENTE_TEMPLATE,
    process.env.WHATSAPP_AVISO_COMISION_PENDIENTE_TEMPLATE_LANG || "es",
    [sistemaOProyecto, valorComision],
    `Aviso de comisión pendiente (WhatsApp no configurado) para ${celular}: debe ${valorComision} por "${sistemaOProyecto}".`
  );
}

export async function enviarAvisoSolicitudUrgente(
  celular: string,
  sistemaOProyecto: string,
  valor: string
): Promise<void> {
  const entregados = await enviarPushACelular(celular, {
    titulo: "Solicitud de Urgente",
    cuerpo: `"${sistemaOProyecto}" pidió activar Urgente por ${valor}. Revisa el panel admin.`,
    url: "/admin",
    tag: "solicitud-urgente",
  });
  if (entregados === 0) {
    // Sin WhatsApp aprobado, el push es el único aviso: que quede visible en los registros.
    console.error(`[Enganche] ALERTA: la solicitud de Urgente de "${sistemaOProyecto}" no llegó por push a ningún dispositivo de ${celular}. Revisa el panel admin.`);
  }
  await enviarPlantillaUtilidad(
    celular,
    process.env.WHATSAPP_AVISO_SOLICITUD_URGENTE_TEMPLATE,
    process.env.WHATSAPP_AVISO_SOLICITUD_URGENTE_TEMPLATE_LANG || "es",
    [sistemaOProyecto, valor],
    `Aviso de solicitud de "Urgente" (WhatsApp no configurado): "${sistemaOProyecto}" pidió activarlo por ${valor} — confirma el pago en el panel admin para ${celular}.`
  );
}

export async function enviarAvisoUrgenteConfirmado(
  celular: string,
  sistemaOProyecto: string
): Promise<void> {
  await enviarPushACelular(celular, {
    titulo: "Tu oferta ya es Urgente ⚡",
    cuerpo: `"${sistemaOProyecto}" ya está destacada como urgente y avisamos a quienes están cerca.`,
    url: "/mis-publicaciones",
    tag: "urgente-confirmado",
  });
  await enviarPlantillaUtilidad(
    celular,
    process.env.WHATSAPP_AVISO_URGENTE_CONFIRMADO_TEMPLATE,
    process.env.WHATSAPP_AVISO_URGENTE_CONFIRMADO_TEMPLATE_LANG || "es",
    [sistemaOProyecto],
    `Aviso de "Urgente" confirmado (WhatsApp no configurado) para ${celular}: "${sistemaOProyecto}" ya está activa como urgente.`
  );
}

export async function enviarAvisoOfertaUrgenteCerca(
  celular: string,
  sistemaOProyecto: string,
  ciudad: string
): Promise<void> {
  await enviarPushACelular(celular, {
    titulo: "⚡ Oferta urgente cerca de ti",
    cuerpo: `"${sistemaOProyecto}" en ${ciudad} necesita a alguien ya.`,
    url: "/feed",
    tag: "urgente-cerca",
  });
  await enviarPlantillaUtilidad(
    celular,
    process.env.WHATSAPP_AVISO_OFERTA_URGENTE_TEMPLATE,
    process.env.WHATSAPP_AVISO_OFERTA_URGENTE_TEMPLATE_LANG || "es",
    [sistemaOProyecto, ciudad],
    `Aviso de oferta urgente cerca (WhatsApp no configurado) para ${celular}: "${sistemaOProyecto}" en ${ciudad} necesita a alguien ya.`
  );
}

export async function enviarAvisoComisionRechazada(
  celular: string,
  sistemaOProyecto: string,
  valorComision: string
): Promise<void> {
  await enviarPushACelular(celular, {
    titulo: "Pago de comisión no confirmado",
    cuerpo: `No pudimos confirmar el pago de ${valorComision} por "${sistemaOProyecto}". Revísalo en la app.`,
    url: "/",
    tag: "comision-rechazada",
  });
  await enviarPlantillaUtilidad(
    celular,
    process.env.WHATSAPP_AVISO_COMISION_RECHAZADA_TEMPLATE,
    process.env.WHATSAPP_AVISO_COMISION_RECHAZADA_TEMPLATE_LANG || "es",
    [sistemaOProyecto, valorComision],
    `Aviso de comisión rechazada (WhatsApp no configurado) para ${celular}: el pago de ${valorComision} por "${sistemaOProyecto}" no fue confirmado.`
  );
}

// Avisos del cierre y la calificación: solo push (no hay plantilla de WhatsApp
// para esto). Un aviso fallido nunca debe tumbar la acción que lo originó.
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
