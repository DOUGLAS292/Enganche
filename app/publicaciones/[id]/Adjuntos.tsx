"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { ACCEPT_ADJUNTOS, MAXIMO_ADJUNTOS, formatoTamano, subirAdjunto } from "@/lib/adjuntosCliente";

export type AdjuntoUI = {
  id: string;
  tipo: string;
  tamanoBytes: number;
  nombre: string;
};

export default function Adjuntos({
  publicacionId,
  adjuntosIniciales,
  puedeEditar,
  subidaActiva,
  avisoFallo,
}: {
  publicacionId: string;
  adjuntosIniciales: AdjuntoUI[];
  puedeEditar: boolean;
  subidaActiva: boolean;
  avisoFallo: boolean;
}) {
  const [adjuntos, setAdjuntos] = useState(adjuntosIniciales);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [errores, setErrores] = useState<string[]>(
    avisoFallo ? ["Algunos archivos no se pudieron subir al publicar. Puedes agregarlos aquí."] : []
  );
  const input = useRef<HTMLInputElement>(null);

  if (adjuntos.length === 0 && !(puedeEditar && subidaActiva) && errores.length === 0) return null;

  const base = `/api/publicaciones/${publicacionId}/adjuntos`;
  const cupo = MAXIMO_ADJUNTOS - adjuntos.length;

  async function recargar() {
    const res = await fetch(base).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (data?.ok) setAdjuntos(data.adjuntos);
  }

  async function agregar(e: ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (archivos.length === 0) return;
    const nuevosErrores: string[] = [];
    if (archivos.length > cupo) {
      nuevosErrores.push(`Solo puedes agregar ${cupo} archivo${cupo === 1 ? "" : "s"} más (máximo ${MAXIMO_ADJUNTOS}).`);
    }
    const aSubir = archivos.slice(0, Math.max(0, cupo));
    for (let i = 0; i < aSubir.length; i++) {
      setSubiendo(`Subiendo ${i + 1} de ${aSubir.length}…`);
      const error = await subirAdjunto(publicacionId, aSubir[i]);
      if (error) nuevosErrores.push(error);
    }
    setSubiendo(null);
    setErrores(nuevosErrores);
    await recargar();
  }

  async function quitar(id: string) {
    if (!confirm("¿Quitar este archivo de la oferta?")) return;
    const res = await fetch(`${base}/${id}`, { method: "DELETE" }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (data?.ok) setAdjuntos((a) => a.filter((x) => x.id !== id));
    else setErrores(["No se pudo quitar el archivo. Intenta de nuevo."]);
  }

  const fotos = adjuntos.filter((a) => a.tipo !== "application/pdf");
  const documentos = adjuntos.filter((a) => a.tipo === "application/pdf");

  return (
    <div className="panel" style={{ marginTop: 16, padding: "14px 16px" }}>
      <p style={{ margin: 0, fontSize: 13, color: "var(--color-mist)" }}>Planos, fotos y medidas</p>

      {adjuntos.length === 0 && (
        <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--color-mist)" }}>
          Aún no hay archivos. Un plano o una foto ayuda a que te coticen mejor.
        </p>
      )}

      {fotos.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 8, marginTop: 10 }}>
          {fotos.map((a) => (
            <div key={a.id} style={{ position: "relative" }}>
              <a href={`${base}/${a.id}`} target="_blank" rel="noopener noreferrer" title={a.nombre}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`${base}/${a.id}`}
                  alt={a.nombre}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 8, border: "1px solid var(--color-borde)", display: "block", background: "var(--color-superficie-2)" }}
                />
              </a>
              {puedeEditar && <BotonQuitar onClick={() => quitar(a.id)} flotante />}
            </div>
          ))}
        </div>
      )}

      {documentos.map((a) => (
        <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
          <a
            href={`${base}/${a.id}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--color-borde)", background: "var(--color-superficie-2)", color: "var(--color-texto)", textDecoration: "none", fontSize: 14 }}
          >
            <span aria-hidden style={{ fontSize: 20 }}>📄</span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>{a.nombre}</span>
            <span style={{ fontSize: 12, color: "var(--color-mist)" }}>{formatoTamano(a.tamanoBytes)}</span>
          </a>
          {puedeEditar && <BotonQuitar onClick={() => quitar(a.id)} />}
        </div>
      ))}

      {puedeEditar && subidaActiva && cupo > 0 && (
        <>
          <input ref={input} type="file" accept={ACCEPT_ADJUNTOS} multiple onChange={agregar} style={{ display: "none" }} />
          <button
            type="button"
            className="boton-linea"
            disabled={subiendo !== null}
            onClick={() => input.current?.click()}
            style={{ width: "100%", marginTop: 12, borderStyle: "dashed" }}
          >
            {subiendo ?? "📎 Agregar plano o foto (PDF, JPG, PNG)"}
          </button>
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--color-mist)" }}>
            Máximo {MAXIMO_ADJUNTOS} archivos de 10 MB. No incluyas nombres, teléfonos, cédulas ni direcciones del cliente.
          </p>
        </>
      )}

      {errores.map((e) => (
        <p key={e} style={{ margin: "8px 0 0", fontSize: 13, color: "#dc2626" }}>{e}</p>
      ))}
    </div>
  );
}

function BotonQuitar({ onClick, flotante }: { onClick: () => void; flotante?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Quitar archivo"
      style={{
        ...(flotante ? { position: "absolute", top: 4, right: 4 } : {}),
        width: 32,
        height: 32,
        borderRadius: 16,
        border: "1px solid var(--color-borde)",
        background: "var(--color-superficie)",
        color: "#dc2626",
        fontSize: 16,
        lineHeight: 1,
        cursor: "pointer",
        flexShrink: 0,
      }}
    >
      ×
    </button>
  );
}
