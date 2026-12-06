"use client";

import { useState } from "react";
import { MAX_NOTAS_ADICIONALES, validarNotaAdicional } from "@/lib/validation/notasAdicionales";

// Notas adicionales de la oferta. Siempre se muestran como TEXTO PLANO (React
// escapa el contenido; nunca se usa dangerouslySetInnerHTML).
export default function NotasAdicionales({
  publicacionId,
  notaInicial,
  puedeEditar,
}: {
  publicacionId: string;
  notaInicial: string | null;
  puedeEditar: boolean;
}) {
  const [nota, setNota] = useState<string | null>(notaInicial);
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState(notaInicial ?? "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!nota && !puedeEditar) return null;

  async function guardar() {
    setError(null);
    const v = validarNotaAdicional(borrador);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    setGuardando(true);
    try {
      const res = await fetch(`/api/publicaciones/${publicacionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notasAdicionales: v.valor }),
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok) {
        setError(data?.error ?? "No se pudo guardar.");
        return;
      }
      setNota(data.notasAdicionales ?? null);
      setBorrador(data.notasAdicionales ?? "");
      setEditando(false);
    } catch {
      setError("Error de conexión.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="panel" style={{ marginTop: 16, padding: "14px 16px" }}>
      <p style={{ margin: 0, fontSize: 13, color: "var(--color-mist)" }}>Notas adicionales</p>
      {editando ? (
        <>
          <textarea
            value={borrador}
            onChange={(e) => setBorrador(e.target.value)}
            maxLength={MAX_NOTAS_ADICIONALES}
            rows={5}
            className="input-vidrio"
            style={{ marginTop: 8, resize: "vertical" }}
            placeholder="Ej: Los vidrios ya están cortados y en la obra. Hay andamio. Pago 50% anticipo y 50% al entregar."
          />
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--color-mist)" }}>
            No pongas teléfonos, correos ni enlaces: para hablar usen el chat de Enganche. ({borrador.length}/{MAX_NOTAS_ADICIONALES})
          </p>
          {error && <p style={{ margin: "6px 0 0", fontSize: 13, color: "#dc2626" }}>{error}</p>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button type="button" onClick={guardar} disabled={guardando} className="boton-linea" style={{ flex: 1 }}>
              {guardando ? "Guardando…" : "Guardar"}
            </button>
            <button
              type="button"
              disabled={guardando}
              className="boton-linea"
              style={{ flex: 1 }}
              onClick={() => {
                setEditando(false);
                setBorrador(nota ?? "");
                setError(null);
              }}
            >
              Cancelar
            </button>
          </div>
        </>
      ) : (
        <>
          {nota ? (
            <p style={{ margin: "6px 0 0", fontSize: 14, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{nota}</p>
          ) : (
            <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--color-mist)" }}>
              Aún no agregaste notas. Puedes ampliar la oferta: material ya disponible, si se produce en planta, andamio, forma de pago.
            </p>
          )}
          {puedeEditar && (
            <button type="button" onClick={() => setEditando(true)} className="boton-linea" style={{ marginTop: 10, width: "100%" }}>
              {nota ? "Editar notas" : "Agregar notas"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
