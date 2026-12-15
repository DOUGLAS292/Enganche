"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ResponderSoporte({ celular, restante }: { celular: string; restante: string }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar() {
    setError(null);
    setCargando(true);
    try {
      const res = await fetch(`/api/admin/soporte/${celular}/responder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!data.ok) {
        setError(data.error ?? "No se pudo enviar.");
        return;
      }
      setTexto("");
      router.refresh();
    } catch {
      setError("Error de conexión.");
    } finally {
      setCargando(false);
    }
  }

  return (
    <div style={{ marginTop: 16 }}>
      {error && <p style={{ color: "#dc2626", fontSize: 12, margin: "0 0 6px" }}>{error}</p>}
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        maxLength={4096}
        rows={3}
        className="input-vidrio"
        placeholder="Escribe tu respuesta. Le llega por WhatsApp desde la línea de soporte."
        style={{ width: "100%" }}
      />
      <button onClick={enviar} disabled={cargando || texto.trim().length === 0} className="boton-primario" style={{ marginTop: 6, width: "100%" }}>
        {cargando ? "Enviando…" : "Enviar por WhatsApp"}
      </button>
      <p style={{ fontSize: 11, color: "var(--color-mist)", margin: "6px 0 0" }}>
        Puedes contestar durante {restante} más. Cuando contestas, el asistente deja quieta esta conversación por un tiempo.
      </p>
    </div>
  );
}
