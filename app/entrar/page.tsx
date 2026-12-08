"use client";

import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Paso = "celular" | "codigo";
type Canal = "whatsapp" | "sms";

const ETIQUETA: Record<Canal, string> = { whatsapp: "WhatsApp", sms: "SMS" };
// Segundos antes de ofrecer "Reenviar código" (un SMS puede tardar en llegar).
const ESPERA_REENVIO_SEG = 30;

export default function Entrar() {
  const router = useRouter();
  const [paso, setPaso] = useState<Paso>("celular");
  const [celular, setCelular] = useState("");
  const [codigo, setCodigo] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codigoDesarrollo, setCodigoDesarrollo] = useState<string | null>(null);
  const [canales, setCanales] = useState<Canal[]>([]);
  // Canal usado en el último envío, para reenviar por el mismo.
  const [canalUsado, setCanalUsado] = useState<Canal | null>(null);
  // Por dónde salió de verdad (otp.com puede mandar el "SMS" por WhatsApp).
  const [entregadoPor, setEntregadoPor] = useState<Canal | null>(null);
  // Cuántos envíos lleva este celular en esta pantalla (cada reenvío es un SMS nuevo).
  const [envios, setEnvios] = useState(0);
  const [segundosReenvio, setSegundosReenvio] = useState(0);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (segundosReenvio <= 0) return;
    const t = setTimeout(() => setSegundosReenvio((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [segundosReenvio]);

  // Si esta consulta falla o tarda (señal móvil débil), el botón igual queda
  // activo: con un solo canal configurado el servidor lo escoge por su cuenta.
  useEffect(() => {
    fetch("/api/auth/otp/canales")
      .then((r) => r.json())
      .then((d) => setCanales(d.canales ?? []))
      .catch(() => setCanales([]));
  }, []);

  async function pedirCodigo(canal: Canal | null, esReenvio = false, via?: "whatsapp") {
    setError(null);
    setAviso(null);
    setCargando(true);
    try {
      const res = await fetch("/api/auth/otp/solicitar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ celular, canal, intento: esReenvio ? envios : 0, ...(via ? { via } : {}) }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error ?? "No se pudo enviar el código.");
        // Si fue un reenvío fallido, se deja volver a intentar en poco tiempo.
        if (esReenvio) setSegundosReenvio(15);
        return;
      }
      setCelular(data.celular);
      setCodigoDesarrollo(data.codigoDesarrollo ?? null);
      setCanalUsado(data.canal ?? canal);
      setEntregadoPor(data.entregadoPor ?? data.canal ?? null);
      setEnvios(esReenvio ? envios + 1 : 1);
      setSegundosReenvio(ESPERA_REENVIO_SEG);
      if (esReenvio) {
        setCodigo("");
        setAviso("Te enviamos un código nuevo. Usa el último que te llegue.");
      }
      setPaso("codigo");
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
    } finally {
      setCargando(false);
    }
  }

  async function verificarCodigo(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCargando(true);
    try {
      const res = await fetch("/api/auth/otp/verificar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ celular, codigo }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error ?? "El código no es correcto.");
        return;
      }
      router.push(data.usuarioExistente ? "/" : "/registro");
      router.refresh();
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
    } finally {
      setCargando(false);
    }
  }

  function enviarFormulario(e: FormEvent) {
    e.preventDefault();
    pedirCodigo(canales.length === 1 ? canales[0] : null);
  }

  return (
    <main className="reticula" style={{ maxWidth: 420, margin: "0 auto", padding: "56px 20px" }}>
      <h1 className="titular" style={{ fontSize: 28, fontWeight: 700 }}>Entrar a Enganche</h1>

      {paso === "celular" && (
        <form onSubmit={enviarFormulario}>
          <p style={{ color: "var(--color-mist)" }}>Te enviamos un código de 6 dígitos, sin contraseñas.</p>
          <label htmlFor="celular" style={labelStyle}>
            Número de celular
          </label>
          <input
            id="celular"
            type="tel"
            inputMode="numeric"
            placeholder="300 123 4567"
            value={celular}
            onChange={(e) => setCelular(e.target.value)}
            required
            className="input-vidrio"
          />
          {error && <p style={errorStyle}>{error}</p>}
          {canales.length > 1 ? (
            <div style={{ display: "grid", gap: 10, marginTop: 20 }}>
              <p style={{ color: "var(--color-texto-tenue)", fontSize: 14, margin: 0 }}>¿Cómo quieres recibir el código?</p>
              {canales.map((canal) => (
                <button
                  key={canal}
                  type="button"
                  disabled={cargando}
                  onClick={() => pedirCodigo(canal)}
                  className="boton-primario"
                >
                  {cargando ? "Enviando…" : `Recibir por ${ETIQUETA[canal]}`}
                </button>
              ))}
            </div>
          ) : (
            <button type="submit" disabled={cargando} className="boton-primario" style={{ marginTop: 20 }}>
              {cargando ? "Enviando…" : canales.length === 1 ? `Enviar código por ${ETIQUETA[canales[0]]}` : "Enviar código"}
            </button>
          )}
        </form>
      )}

      {paso === "codigo" && (
        <form onSubmit={verificarCodigo}>
          <p style={{ color: "var(--color-mist)" }}>
            Escribe el código de 6 dígitos que te enviamos {entregadoPor ? `por ${ETIQUETA[entregadoPor]} ` : ""}al {celular}.
            {canalUsado === "sms" &&
              (entregadoPor === "whatsapp"
                ? " Búscalo en tus chats de WhatsApp."
                : " Puede tardar hasta un minuto. Búscalo en tus mensajes de texto y también en WhatsApp.")}
          </p>
          {codigoDesarrollo && (
            <p style={{ color: "var(--color-acento-claro)", fontSize: 13 }}>
              Modo desarrollo (ningún canal configurado) — tu código es <strong>{codigoDesarrollo}</strong>
            </p>
          )}
          <label htmlFor="codigo" style={labelStyle}>
            Código de 6 dígitos
          </label>
          <input
            id="codigo"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
            required
            className="input-vidrio"
            style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.1em" }}
          />
          {aviso && <p style={{ color: "var(--color-acento-claro)", marginTop: 10, fontSize: 14 }}>{aviso}</p>}
          {error && <p style={errorStyle}>{error}</p>}
          <button type="submit" disabled={cargando} className="boton-primario" style={{ marginTop: 20 }}>
            {cargando ? "Verificando…" : "Verificar"}
          </button>
          <button
            type="button"
            disabled={cargando || segundosReenvio > 0}
            onClick={() => pedirCodigo(canalUsado, true)}
            className="boton-linea"
            style={{ width: "100%", marginTop: 8 }}
          >
            {segundosReenvio > 0 ? `¿No te llegó? Reenviar en ${segundosReenvio} s` : "¿No te llegó? Reenviar código"}
          </button>
          {canalUsado === "sms" && entregadoPor !== "whatsapp" && (
            <button
              type="button"
              disabled={cargando || segundosReenvio > 0}
              onClick={() => pedirCodigo(canalUsado, true, "whatsapp")}
              className="boton-linea"
              style={{ width: "100%", marginTop: 8 }}
            >
              {segundosReenvio > 0 ? "Si el SMS no llega, podrás pedirlo por WhatsApp" : "Recibir el código por WhatsApp"}
            </button>
          )}
          <button type="button" onClick={() => {
              setPaso("celular");
              setCodigo("");
              setError(null);
              setAviso(null);
            }} className="boton-linea" style={{ width: "100%", marginTop: 8 }}>
            Cambiar número
          </button>
        </form>
      )}
    </main>
  );
}

const labelStyle: CSSProperties = { display: "block", marginTop: 16, marginBottom: 6, fontSize: 14, color: "var(--color-texto-tenue)" };

const errorStyle: CSSProperties = { color: "#dc2626", marginTop: 10, fontSize: 14 };
