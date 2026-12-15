"use client";

import { useState } from "react";

// Solo comparte el enlace: no pide ni lee los contactos del celular.
export default function CompartirEnlace({ enlace, mensaje }: { enlace: string; mensaje: string }) {
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(enlace);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Si el navegador no deja copiar, el enlace sigue visible para copiarlo a mano.
    }
  }

  return (
    <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(mensaje)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="boton-primario"
        style={{ flex: 1, textAlign: "center" }}
      >
        Compartir por WhatsApp
      </a>
      <button type="button" onClick={copiar} className="boton-linea" style={{ flex: 1 }}>
        {copiado ? "¡Copiado!" : "Copiar enlace"}
      </button>
    </div>
  );
}
