"use client";

import { MAX_NOTAS_ADICIONALES, validarNotaAdicional } from "@/lib/validation/notasAdicionales";
import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PROYECTOS_SUGERIDOS } from "@/lib/constants/proyectos";
import { minimoPorM2, valorMinimo } from "@/lib/constants/precios";
import { formatCOP } from "@/lib/format";
import { ACCEPT_ADJUNTOS, MAXIMO_ADJUNTOS, formatoTamano, subirAdjunto, validarAdjunto } from "@/lib/adjuntosCliente";

const TIPOS = [
  { valor: "instalacion", etiqueta: "Instalación" },
  { valor: "produccion", etiqueta: "Producción" },
] as const;

const NIVELES = [
  { valor: "tradicional", etiqueta: "Nivel 1 · Tradicional" },
  { valor: "superior", etiqueta: "Nivel 2 · Superior" },
  { valor: "especializada", etiqueta: "Nivel 3 · Especializada" },
] as const;

const LUGARES_FABRICACION = [
  { valor: "instalaciones_ofertante", etiqueta: "En mis instalaciones (el postulante solo pone la mano de obra)" },
  { valor: "taller_postulante", etiqueta: "El postulante debe tener su propio taller" },
] as const;

type NivelSistema = keyof typeof PROYECTOS_SUGERIDOS;
type EstadoUbicacion = "sin_pedir" | "pidiendo" | "lista" | "denegada";

export default function PublicarForm({ adjuntosActivos }: { adjuntosActivos: boolean }) {
  const router = useRouter();
  const [tipoTrabajo, setTipoTrabajo] = useState<string>("instalacion");
  const [nivelSistema, setNivelSistema] = useState<NivelSistema>("tradicional");
  const [lugarFabricacion, setLugarFabricacion] = useState<string>("instalaciones_ofertante");
  const [descripcion, setDescripcion] = useState("");
  const [cantidad, setCantidad] = useState("");
  const [mtr2, setMtr2] = useState("");
  const [valorOfertado, setValorOfertado] = useState("");
  const [fechaInicio, setFechaInicio] = useState("");
  const [fechaFin, setFechaFin] = useState("");
  const [notas, setNotas] = useState("");
  const [ciudad, setCiudad] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [estadoUbicacion, setEstadoUbicacion] = useState<EstadoUbicacion>("sin_pedir");
  const [requiereSeguridad, setRequiereSeguridad] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [errorArchivos, setErrorArchivos] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<string | null>(null);
  const inputArchivos = useRef<HTMLInputElement>(null);

  function elegirArchivos(e: ChangeEvent<HTMLInputElement>) {
    const nuevos = Array.from(e.target.files ?? []);
    e.target.value = "";
    const errores: string[] = [];
    const validos = nuevos.filter((f) => {
      const err = validarAdjunto(f);
      if (err) errores.push(err);
      return !err;
    });
    const todos = [...archivos, ...validos];
    if (todos.length > MAXIMO_ADJUNTOS) errores.push(`Máximo ${MAXIMO_ADJUNTOS} archivos por oferta.`);
    setArchivos(todos.slice(0, MAXIMO_ADJUNTOS));
    setErrorArchivos(errores.length ? errores.join(" ") : null);
  }

  function pedirUbicacion() {
    if (!navigator.geolocation) {
      setEstadoUbicacion("denegada");
      return;
    }
    setEstadoUbicacion("pidiendo");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setEstadoUbicacion("lista");
      },
      () => setEstadoUbicacion("denegada"),
      { enableHighAccuracy: false, timeout: 10000 }
    );
  }

  const mtr2Num = Number(mtr2);
  const minimo = minimoPorM2(tipoTrabajo, tipoTrabajo === "produccion" ? lugarFabricacion : null);
  const valorMinimoOferta =
    minimo && mtr2 !== "" && Number.isFinite(mtr2Num) && mtr2Num > 0 ? valorMinimo(mtr2Num, minimo) : null;
  const valorBajo = valorMinimoOferta !== null && valorOfertado !== "" && Number(valorOfertado) < valorMinimoOferta;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (fechaInicio && fechaFin && fechaFin < fechaInicio) {
      setError("La fecha de fin no puede ser antes de la fecha de inicio.");
      return;
    }
    const notaValidada = validarNotaAdicional(notas);
    if (!notaValidada.ok) {
      setError(notaValidada.error);
      return;
    }
    setCargando(true);
    try {
      const res = await fetch("/api/publicaciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipoTrabajo,
          nivelSistema,
          sistemaOProyecto: descripcion,
          cantidad,
          mtr2: mtr2 || undefined,
          valorOfertado: Number(valorOfertado),
          fechaInicio: fechaInicio || undefined,
          fechaFin: fechaFin || undefined,
          notasAdicionales: notas.trim() || undefined,
          ciudad,
          lat: coords?.lat,
          lng: coords?.lng,
          requiereSeguridad,
          lugarFabricacion: tipoTrabajo === "produccion" ? lugarFabricacion : undefined,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error ?? "No se pudo publicar.");
        return;
      }
      // La oferta ya quedó publicada; ahora se suben los archivos uno por uno.
      // Si alguno falla, la oferta no se pierde: el autor lo ve avisado en el
      // detalle y puede reintentarlo ahí mismo.
      let fallo = false;
      for (let i = 0; i < archivos.length; i++) {
        setProgreso(`Subiendo archivo ${i + 1} de ${archivos.length}…`);
        if (await subirAdjunto(data.id, archivos[i])) fallo = true;
      }
      router.push(`/publicaciones/${data.id}${fallo ? "?avisoAdjuntos=fallo" : ""}`);
      router.refresh();
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
    } finally {
      setCargando(false);
      setProgreso(null);
    }
  }

  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "48px 20px 80px" }}>
      <Link href="/" className="enlace-volver">
        ← Inicio
      </Link>
      <h1 className="titular" style={{ fontSize: 26, marginTop: 14, fontWeight: 700 }}>Publicar una oferta</h1>
      <p style={{ color: "var(--color-mist)" }}>
        Pon un valor justo, acorde al mercado. Enganche protege un mínimo por metro cuadrado.
      </p>
      <div className="panel" style={{ padding: "12px 14px", fontSize: 13, marginBottom: 6 }}>
        <p style={{ margin: 0, fontWeight: 700 }}>Una oferta es un trabajo, no un servicio</p>
        <p style={{ margin: "4px 0 0", color: "var(--color-mist)" }}>
          Publica el trabajo que necesitas que otro haga, por ejemplo: “Instalar 8 ventanas S-80 en aluminio, Cali”, con cantidad, m² y ciudad.
          No publiques tus servicios ni tu mano de obra: para eso te postulas a las ofertas de otros. Las publicaciones de servicios se cancelan.
        </p>
      </div>

      <form onSubmit={enviar}>
        <Campo etiqueta="Tipo de trabajo">
          <Radios opciones={TIPOS} valor={tipoTrabajo} onChange={setTipoTrabajo} nombre="tipoTrabajo" columnas={2} />
        </Campo>

        <Campo etiqueta="Nivel del sistema">
          <Radios opciones={NIVELES} valor={nivelSistema} onChange={(v) => setNivelSistema(v as NivelSistema)} nombre="nivelSistema" columnas={1} />
        </Campo>

        {tipoTrabajo === "produccion" && (
          <Campo etiqueta="¿Dónde se fabrica?">
            <Radios opciones={LUGARES_FABRICACION} valor={lugarFabricacion} onChange={setLugarFabricacion} nombre="lugarFabricacion" columnas={1} />
          </Campo>
        )}

        <Campo etiqueta="Descripción">
          <input
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            required
            className="input-vidrio"
            placeholder="Ej: Ventanas, puertas, divisiones de baño, gabinetes…"
          />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
            {PROYECTOS_SUGERIDOS[nivelSistema].map((s) => (
              <button type="button" key={s} onClick={() => setDescripcion(s)} className="chip-tecnico" style={{ cursor: "pointer", color: "var(--color-mist)" }}>
                {s}
              </button>
            ))}
          </div>
        </Campo>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Campo etiqueta="Cantidad de productos">
            <input
              type="number"
              min={1}
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              required
              className="input-vidrio"
              placeholder="Ej: 3"
            />
          </Campo>
          <Campo etiqueta="m² (obligatorio)">
            <input
              type="number"
              min={0}
              step="0.1"
              value={mtr2}
              onChange={(e) => setMtr2(e.target.value)}
              required
              className="input-vidrio"
              placeholder="Ej: 13,4"
            />
          </Campo>
        </div>

        <Campo etiqueta="Valor ofertado (COP)">
          <input
            type="number"
            min={0}
            step={1000}
            value={valorOfertado}
            onChange={(e) => setValorOfertado(e.target.value)}
            required
            className="input-vidrio"
          />
          {valorBajo && (
            <p style={{ margin: "6px 0 0", fontSize: 13, color: "#b00020" }}>
              Para {mtr2} m² {minimo?.descripcion}, el valor mínimo de referencia es {formatCOP(valorMinimoOferta ?? 0)}. Revisa los metros o el valor.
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
          Escribe aquí las fechas en que verdaderamente se necesita hacer el trabajo: desde cuándo se puede empezar (inicio) y para cuándo debe estar terminado (fin). No es la fecha de publicación ni de cierre de la oferta.
        </p>

        <Campo etiqueta="Notas adicionales (opcional)">
          <textarea
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            maxLength={MAX_NOTAS_ADICIONALES}
            rows={4}
            className="input-vidrio"
            style={{ resize: "vertical" }}
            placeholder="Ej: Los vidrios ya están cortados y en la obra. Hay andamio. Pago 50% anticipo y 50% al entregar."
          />
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--color-mist)" }}>
            Amplía la información de la oferta: material ya disponible, si se produce en planta, transporte, andamio, forma de pago. No pongas teléfonos, correos ni enlaces: para hablar usen el chat de Enganche. ({notas.length}/{MAX_NOTAS_ADICIONALES})
          </p>
        </Campo>

        <Campo etiqueta="Ciudad">
          <input value={ciudad} onChange={(e) => setCiudad(e.target.value)} required className="input-vidrio" placeholder="Ej: Cali" />
        </Campo>

        <Campo etiqueta="Ubicación exacta (opcional, ayuda a que te vean por cercanía)">
          <button type="button" onClick={pedirUbicacion} className="boton-linea" style={{ width: "100%", borderStyle: "dashed" }}>
            {estadoUbicacion === "lista"
              ? "✓ Ubicación capturada"
              : estadoUbicacion === "pidiendo"
                ? "Obteniendo ubicación…"
                : "Usar mi ubicación actual"}
          </button>
          {estadoUbicacion === "denegada" && (
            <p style={{ color: "var(--color-acento-claro)", fontSize: 12, marginTop: 6 }}>
              No se pudo obtener tu ubicación. La oferta igual se publica, pero solo aparecerá al filtrar por ciudad, no por cercanía.
            </p>
          )}
        </Campo>

        <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 20, fontSize: 14 }}>
          <input type="checkbox" checked={requiereSeguridad} onChange={(e) => setRequiereSeguridad(e.target.checked)} />
          Requiere seguridad social al día (ARL / EPS)
        </label>

        {adjuntosActivos && (
          <Campo etiqueta="Planos, fotos o medidas (opcional)">
            <input
              ref={inputArchivos}
              type="file"
              accept={ACCEPT_ADJUNTOS}
              multiple
              onChange={elegirArchivos}
              style={{ display: "none" }}
            />
            {archivos.map((f, i) => (
              <div
                key={`${f.name}-${i}`}
                style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", marginBottom: 6, borderRadius: 10, border: "1px solid var(--color-borde)", background: "var(--color-superficie)", fontSize: 13 }}
              >
                <span aria-hidden>{f.type === "application/pdf" ? "📄" : "🖼️"}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
                <span style={{ color: "var(--color-mist)" }}>{formatoTamano(f.size)}</span>
                <button
                  type="button"
                  aria-label={`Quitar ${f.name}`}
                  onClick={() => setArchivos((a) => a.filter((_, j) => j !== i))}
                  style={{ width: 32, height: 32, border: "none", background: "transparent", color: "#dc2626", fontSize: 18, cursor: "pointer" }}
                >
                  ×
                </button>
              </div>
            ))}
            {archivos.length < MAXIMO_ADJUNTOS && (
              <button
                type="button"
                onClick={() => inputArchivos.current?.click()}
                className="boton-linea"
                style={{ width: "100%", borderStyle: "dashed" }}
              >
                📎 Adjuntar PDF o foto
              </button>
            )}
            <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--color-mist)" }}>
              Hasta {MAXIMO_ADJUNTOS} archivos (PDF, JPG o PNG, máx. 10 MB c/u). Las fotos se reducen y se les quita la ubicación GPS. No incluyas nombres, teléfonos, cédulas ni direcciones del cliente.
            </p>
            {errorArchivos && <p style={{ margin: "6px 0 0", fontSize: 13, color: "#dc2626" }}>{errorArchivos}</p>}
          </Campo>
        )}

        {error && <p style={{ color: "#dc2626", fontSize: 14 }}>{error}</p>}

        <button type="submit" disabled={cargando} className="boton-primario" style={{ marginTop: 24 }}>
          {cargando ? (progreso ?? "Publicando…") : "Publicar oferta"}
        </button>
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

function Radios<T extends string>({
  opciones,
  valor,
  onChange,
  nombre,
  columnas,
}: {
  opciones: readonly { valor: T; etiqueta: string }[];
  valor: T;
  onChange: (v: T) => void;
  nombre: string;
  columnas: number;
}) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${columnas}, 1fr)`, gap: 8 }}>
      {opciones.map((op) => (
        <label
          key={op.valor}
          style={{
            textAlign: "center",
            padding: "8px 6px",
            borderRadius: 10,
            border: `1px solid ${valor === op.valor ? "var(--color-acento-claro)" : "var(--color-borde)"}`,
            background: valor === op.valor ? "var(--color-superficie-2)" : "var(--color-superficie)",
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          <input
            type="radio"
            name={nombre}
            value={op.valor}
            checked={valor === op.valor}
            onChange={() => onChange(op.valor)}
            style={{ display: "none" }}
          />
          {op.etiqueta}
        </label>
      ))}
    </div>
  );
}

