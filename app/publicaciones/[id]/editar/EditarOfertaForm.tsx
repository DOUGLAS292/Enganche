"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { minimoPorM2, valorMinimo } from "@/lib/constants/precios";
import { formatCOP } from "@/lib/format";
import { MAX_NOTAS_ADICIONALES, validarNotaAdicional } from "@/lib/validation/notasAdicionales";

export type OfertaEditable = {
  id: string;
  tipo_trabajo: string;
  sistema_o_proyecto: string;
  cantidad: string;
  mtr2: string | null;
  valor_ofertado: number | string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  lugar_fabricacion: string | null;
  requiere_seguridad: boolean;
  notas_adicionales: string | null;
  postulantes?: number;
};

const LUGARES = [
  { valor: "instalaciones_ofertante", etiqueta: "En mis instalaciones (el postulante solo pone la mano de obra)" },
  { valor: "taller_postulante", etiqueta: "El postulante debe tener su propio taller" },
];

export default function EditarOfertaForm({ oferta }: { oferta: OfertaEditable }) {
  const router = useRouter();
  const [descripcion, setDescripcion] = useState(oferta.sistema_o_proyecto);
  const [cantidad, setCantidad] = useState(String(oferta.cantidad));
  const [mtr2, setMtr2] = useState(oferta.mtr2 ?? "");
  const [valorOfertado, setValorOfertado] = useState(String(oferta.valor_ofertado));
  const [fechaInicio, setFechaInicio] = useState(oferta.fecha_inicio ?? "");
  const [fechaFin, setFechaFin] = useState(oferta.fecha_fin ?? "");
  const [lugar, setLugar] = useState(oferta.lugar_fabricacion ?? "instalaciones_ofertante");
  const [seguridad, setSeguridad] = useState(oferta.requiere_seguridad);
  const [notas, setNotas] = useState(oferta.notas_adicionales ?? "");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const esProduccion = oferta.tipo_trabajo === "produccion";
  const mtr2Num = Number(mtr2);
  const minimo = minimoPorM2(oferta.tipo_trabajo, esProduccion ? lugar : null);
  const valorMin = minimo && mtr2 !== "" && Number.isFinite(mtr2Num) && mtr2Num > 0 ? valorMinimo(mtr2Num, minimo) : null;
  const valorBajo = valorMin !== null && valorOfertado !== "" && Number(valorOfertado) < valorMin;
  const postulantes = oferta.postulantes ?? 0;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (fechaInicio && fechaFin && fechaFin < fechaInicio) {
      setError("La fecha de fin no puede ser antes de la fecha de inicio.");
      return;
    }
    const nota = validarNotaAdicional(notas);
    if (!nota.ok) {
      setError(nota.error);
      return;
    }
    setCargando(true);
    try {
      const res = await fetch(`/api/publicaciones/${oferta.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sistemaOProyecto: descripcion,
          cantidad,
          mtr2,
          valorOfertado: Number(valorOfertado),
          fechaInicio: fechaInicio || undefined,
          fechaFin: fechaFin || undefined,
          lugarFabricacion: esProduccion ? lugar : undefined,
          requiereSeguridad: seguridad,
          notasAdicionales: nota.valor ?? "",
        }),
      });
      const data = await res.json().catch(() => null);
      if (!data?.ok) {
        setError(data?.error ?? "No se pudo guardar.");
        return;
      }
      router.push(`/publicaciones/${oferta.id}`);
      router.refresh();
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
    } finally {
      setCargando(false);
    }
  }

  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "48px 20px 80px" }}>
      <Link href={`/publicaciones/${oferta.id}`} className="enlace-volver">
        ← Volver a la oferta
      </Link>
      <h1 className="titular" style={{ fontSize: 24, marginTop: 14 }}>Editar oferta</h1>
      <p style={{ color: "var(--color-mist)", fontSize: 13, marginTop: 0 }}>
        Solo se puede editar mientras la oferta está abierta y sin elegido. El tipo de trabajo, el nivel y la ciudad no cambian: para eso cancela y publica otra.
      </p>
      {postulantes > 0 && (
        <p className="panel" style={{ padding: "10px 12px", fontSize: 13 }}>
          {postulantes} persona{postulantes === 1 ? "" : "s"} ya se postuló. Si cambias el valor, los m² o las fechas, le{postulantes === 1 ? "" : "s"} llegará un aviso, y el cambio queda en el historial de la oferta.
        </p>
      )}

      <form onSubmit={guardar}>
        <Campo etiqueta="Descripción">
          <input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} required maxLength={200} className="input-vidrio" />
        </Campo>

        {esProduccion && (
          <Campo etiqueta="¿Dónde se fabrica?">
            <div style={{ display: "grid", gap: 8 }}>
              {LUGARES.map((l) => (
                <label key={l.valor} style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="radio" name="lugar" checked={lugar === l.valor} onChange={() => setLugar(l.valor)} />
                  {l.etiqueta}
                </label>
              ))}
            </div>
          </Campo>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Campo etiqueta="Cantidad de productos">
            <input type="number" min={1} value={cantidad} onChange={(e) => setCantidad(e.target.value)} required className="input-vidrio" />
          </Campo>
          <Campo etiqueta="m²">
            <input type="number" min={0} step="0.1" value={mtr2} onChange={(e) => setMtr2(e.target.value)} required className="input-vidrio" />
          </Campo>
        </div>

        <Campo etiqueta="Valor ofertado (COP)">
          <input type="number" min={0} step={1000} value={valorOfertado} onChange={(e) => setValorOfertado(e.target.value)} required className="input-vidrio" />
          {valorBajo && (
            <p style={{ margin: "6px 0 0", fontSize: 13, color: "#b00020" }}>
              Para {mtr2} m² {minimo?.descripcion}, el valor mínimo de referencia es {formatCOP(valorMin ?? 0)}. Revisa los metros o el valor.
            </p>
          )}
        </Campo>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Campo etiqueta="Fecha de inicio (opcional)">
            <input type="date" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} className="input-vidrio" />
          </Campo>
          <Campo etiqueta="Fecha de fin (opcional)">
            <input type="date" value={fechaFin} min={fechaInicio || undefined} onChange={(e) => setFechaFin(e.target.value)} className="input-vidrio" />
          </Campo>
        </div>
        <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--color-mist)" }}>
          Son las fechas en que verdaderamente se necesita hacer el trabajo: desde cuándo se puede empezar (inicio) y para cuándo debe estar terminado (fin). No es la fecha de publicación ni de cierre de la oferta.
        </p>

        <Campo etiqueta="Notas adicionales (opcional)">
          <textarea
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            maxLength={MAX_NOTAS_ADICIONALES}
            rows={4}
            className="input-vidrio"
            style={{ resize: "vertical" }}
          />
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--color-mist)" }}>
            No pongas teléfonos, correos ni enlaces: para hablar usen el chat de Enganche. ({notas.length}/{MAX_NOTAS_ADICIONALES})
          </p>
        </Campo>

        <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 20, fontSize: 14 }}>
          <input type="checkbox" checked={seguridad} onChange={(e) => setSeguridad(e.target.checked)} />
          Requiere seguridad social al día (ARL / EPS)
        </label>

        {error && <p style={{ color: "#dc2626", fontSize: 14 }}>{error}</p>}

        <button type="submit" disabled={cargando} className="boton-primario" style={{ marginTop: 24 }}>
          {cargando ? "Guardando…" : "Guardar cambios"}
        </button>
        <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--color-mist)" }}>
          Los planos y fotos se agregan o quitan desde la oferta.
        </p>
      </form>
    </main>
  );
}

function Campo({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div style={{ marginTop: 18 }}>
      <label style={{ display: "block", marginBottom: 6, fontSize: 14, color: "var(--color-texto-tenue)" }}>{etiqueta}</label>
      {children}
    </div>
  );
}
