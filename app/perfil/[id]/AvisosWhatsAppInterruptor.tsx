"use client";

import { useState, type CSSProperties } from "react";

// Interruptor en el propio perfil para encender o apagar los avisos por
// WhatsApp (postulaciones, elegido, mensajes, ofertas por vencer, comisiones).
export default function AvisosWhatsAppInterruptor({ activoInicial }: { activoInicial: boolean }) {
  const [activo, setActivo] = useState(activoInicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cambiar() {
    const nuevo = !activo;
    setError(null);
    setGuardando(true);
    try {
      const res = await fetch("/api/perfil/avisos-whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activo: nuevo }),
      });
      if (!res.ok) throw new Error();
      setActivo(nuevo);
    } catch {
      setError("No pudimos guardar el cambio. Intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="panel" style={caja}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Avisos por WhatsApp</p>
        <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--color-mist)", lineHeight: 1.5 }}>
          {activo
            ? "Te avisamos por WhatsApp cuando alguien se postula a tu oferta, cuando te eligen, cuando te escriben en el chat y cuando una oferta o comisión necesita tu atención."
            : "Apagados. Seguirás viendo tus avisos dentro de la app y, si los activaste, en las notificaciones del celular."}
        </p>
        {error && <p style={{ margin: "6px 0 0", fontSize: 12, color: "#dc2626" }}>{error}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={activo}
        aria-label="Avisos por WhatsApp"
        onClick={cambiar}
        disabled={guardando}
        style={{ ...interruptor, background: activo ? "var(--color-marca)" : "var(--color-borde)" }}
      >
        <span style={{ ...perilla, transform: activo ? "translateX(20px)" : "translateX(0)" }} />
      </button>
    </div>
  );
}

const caja: CSSProperties = { marginTop: 16, padding: "14px 16px", display: "flex", gap: 14, alignItems: "center" };
const interruptor: CSSProperties = {
  width: 46,
  height: 26,
  borderRadius: 13,
  border: "none",
  padding: 3,
  cursor: "pointer",
  flexShrink: 0,
  transition: "background 0.2s",
};
const perilla: CSSProperties = {
  display: "block",
  width: 20,
  height: 20,
  borderRadius: "50%",
  background: "#fff",
  transition: "transform 0.2s",
};
