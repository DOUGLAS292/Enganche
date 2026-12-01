"use client";

import { useEffect, useRef, useState } from "react";

// Demostración animada de cómo funciona Enganche, dentro de un celular.
// Cinco escenas que se repiten solas: publicar, llegan postulaciones,
// elegir, el enganche (chat) y el Urgente. Todo es un ejemplo ilustrativo
// (nombres y valores inventados) que respeta las reglas reales: quien
// publica pone el valor, se postulan quienes lo aceptan, los celulares se
// ven al elegir y el Urgente avisa al celular a ejecutores cercanos que
// activaron los avisos.
//
// Accesibilidad: botón de pausa (WCAG 2.2.2), pestañas para saltar a cada
// paso y, si el celular pide "reducir movimiento", no avanza sola ni anima.

const ESCENAS = [
  { id: "publicar", corto: "Publica", texto: "Publicas lo que necesitas, con tu plazo y el valor que pagas." },
  { id: "postulan", corto: "Se postulan", texto: "Talleres e instaladores cercanos que aceptan tu valor se postulan." },
  { id: "eliges", corto: "Eliges", texto: "Revisas calificaciones e historial, y eliges con quién trabajar." },
  { id: "enganche", corto: "¡Enganche!", texto: "Quedan enganchados: se abre el chat y se ven los celulares." },
  { id: "urgente", corto: "Urgente", texto: "¿Es para ya? El Urgente avisa al celular a ejecutores cerca de tu obra." },
] as const;

const DURACION_MS = 4600;

const POSTULANTES = [
  { ini: "TM", nombre: "Taller El Marco", dato: "★ 4,9 · 27 trabajos · 3,1 km" },
  { ini: "JR", nombre: "Jairo R. · Instalador", dato: "★ 4,8 · 41 trabajos · 5,4 km" },
  { ini: "VP", nombre: "Vidrio & Perfil", dato: "★ 4,7 · 15 trabajos · 8,0 km" },
];

export default function DemoCelular() {
  const [actual, setActual] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [reducido, setReducido] = useState(false);
  const [visible, setVisible] = useState(true);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const aplicar = () => setReducido(mq.matches);
    aplicar();
    mq.addEventListener("change", aplicar);
    return () => mq.removeEventListener("change", aplicar);
  }, []);

  // Solo avanza mientras el celular está en pantalla (ahorra batería).
  useEffect(() => {
    const el = raiz.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const corriendo = !pausado && !reducido && visible;

  useEffect(() => {
    if (!corriendo) return;
    const t = window.setTimeout(() => setActual((a) => (a + 1) % ESCENAS.length), DURACION_MS);
    return () => window.clearTimeout(t);
  }, [actual, corriendo]);

  const escena = ESCENAS[actual];

  return (
    <div className={`demo${reducido ? " demo--quieto" : ""}`} ref={raiz}>
      <div className="demo__celular" role="img" aria-label={`Ejemplo de la app Enganche. Paso ${actual + 1} de 5: ${escena.texto}`}>
        <div className="demo__isla" aria-hidden="true" />
        <div className="demo__estado" aria-hidden="true">
          <span>9:41</span>
          <span className="demo__estado-der">
            <i /> <i /> <i />
          </span>
        </div>
        <div className="demo__app-barra" aria-hidden="true">
          <b>
            Enganche<span>.</span>
          </b>
          <em>Ejemplo</em>
        </div>

        <div className="demo__escenas" aria-hidden="true">
          {/* 1 · PUBLICAR */}
          <div className={`demo__escena demo__escena--publicar${actual === 0 ? " demo__escena--activa" : ""}`}>
            <p className="demo__h">Nueva oferta</p>
            <div className="demo__chips">
              <span className="demo__chip">Producción</span>
              <span className="demo__chip demo__chip--on">Instalación</span>
            </div>
            <div className="demo__campo" style={{ ["--i" as string]: 1 }}>
              <small>Sistema</small>
              <span className="demo__tecleo">Ventana corrediza · Línea Tradicional</span>
            </div>
            <div className="demo__fila">
              <div className="demo__campo" style={{ ["--i" as string]: 2 }}>
                <small>Cantidad</small>
                <span>12 ventanas</span>
              </div>
              <div className="demo__campo" style={{ ["--i" as string]: 3 }}>
                <small>Plazo</small>
                <span>8 días</span>
              </div>
            </div>
            <div className="demo__campo" style={{ ["--i" as string]: 4 }}>
              <small>Ciudad</small>
              <span>Jamundí, Valle</span>
            </div>
            <div className="demo__campo demo__campo--valor" style={{ ["--i" as string]: 5 }}>
              <small>Tu valor</small>
              <span>$4.800.000</span>
            </div>
            <div className="demo__campo" style={{ ["--i" as string]: 6 }}>
              <small>Fotos y planos</small>
              <span className="demo__fotos">
                <i /> <i /> <i />
              </span>
            </div>
            <div className="demo__boton demo__boton--tap">
              Publicar oferta
              <i className="demo__dedo" />
            </div>
            <div className="demo__toast">✓ Oferta publicada</div>
          </div>

          {/* 2 · POSTULACIONES */}
          <div className={`demo__escena demo__escena--postulan${actual === 1 ? " demo__escena--activa" : ""}`}>
            <div className="demo__aviso">
              <b>🔔 Nueva postulación</b>
              <span>Taller El Marco aceptó tu valor</span>
            </div>
            <p className="demo__h">Tu oferta</p>
            <div className="demo__resumen">
              <strong>12 ventanas corredizas</strong>
              <span>Jamundí · $4.800.000</span>
              <em className="demo__contador">
                <b>3</b> postulantes
              </em>
            </div>
            {POSTULANTES.map((p, i) => (
              <div key={p.ini} className="demo__postulante" style={{ ["--i" as string]: i }}>
                <span className="demo__avatar">{p.ini}</span>
                <span className="demo__postulante-txt">
                  <strong>{p.nombre}</strong>
                  <small>{p.dato}</small>
                </span>
                <span className="demo__acepta">✓</span>
              </div>
            ))}
            <p className="demo__nota">Solo se postulan quienes aceptan tu valor. Los más cercanos, primero.</p>
          </div>

          {/* 3 · ELEGIR */}
          <div className={`demo__escena demo__escena--eliges${actual === 2 ? " demo__escena--activa" : ""}`}>
            <p className="demo__h">Elige con quién trabajar</p>
            {POSTULANTES.map((p, i) => (
              <div
                key={p.ini}
                className={`demo__postulante${i === 0 ? " demo__postulante--elegido" : " demo__postulante--atenuado"}`}
              >
                <span className="demo__avatar">{p.ini}</span>
                <span className="demo__postulante-txt">
                  <strong>{p.nombre}</strong>
                  <small>{p.dato}</small>
                </span>
                {i === 0 && <span className="demo__sello">Elegido</span>}
              </div>
            ))}
            <div className="demo__perfil">
              <p>Historial</p>
              <div className="demo__barras">
                <i style={{ ["--h" as string]: "70%" }} />
                <i style={{ ["--h" as string]: "92%" }} />
                <i style={{ ["--h" as string]: "84%" }} />
                <i style={{ ["--h" as string]: "100%" }} />
              </div>
              <span>27 trabajos completados · 30 días de garantía</span>
            </div>
            <div className="demo__boton demo__boton--tap">
              Elegir a Taller El Marco
              <i className="demo__dedo" />
            </div>
          </div>

          {/* 4 · ENGANCHE */}
          <div className={`demo__escena demo__escena--enganche${actual === 3 ? " demo__escena--activa" : ""}`}>
            <div className="demo__eslabones">
              <svg viewBox="0 0 120 64" width="132" height="70">
                <rect className="demo__eslabon demo__eslabon--a" x="6" y="14" width="62" height="36" rx="18" />
                <rect className="demo__eslabon demo__eslabon--b" x="52" y="14" width="62" height="36" rx="18" />
              </svg>
              <p>¡Enganchados!</p>
            </div>
            <div className="demo__contacto">📞 Celulares visibles para los dos</div>
            <div className="demo__chat">
              <span className="demo__burbuja demo__burbuja--yo" style={{ ["--i" as string]: 0 }}>
                Hola, ¿arrancamos el lunes en la obra?
              </span>
              <span className="demo__burbuja" style={{ ["--i" as string]: 1 }}>
                Listo. Lunes 7 a.m. con mi cuadrilla 👍
              </span>
              <span className="demo__burbuja demo__burbuja--yo" style={{ ["--i" as string]: 2 }}>
                Perfecto, nos vemos allá 🤝
              </span>
              <span className="demo__escribiendo">
                <i /> <i /> <i />
              </span>
            </div>
          </div>

          {/* 5 · URGENTE */}
          <div className={`demo__escena demo__escena--urgente${actual === 4 ? " demo__escena--activa" : ""}`}>
            <p className="demo__h">¿Lo necesitas ya?</p>
            <div className="demo__interruptor">
              <span>
                <b>⚡ Urgente</b>
                <small>Aviso inmediato al celular</small>
              </span>
              <i className="demo__switch" />
            </div>
            <div className="demo__radar">
              <span className="demo__onda" style={{ ["--i" as string]: 0 }} />
              <span className="demo__onda" style={{ ["--i" as string]: 1 }} />
              <span className="demo__onda" style={{ ["--i" as string]: 2 }} />
              <span className="demo__pin">Tu obra</span>
              <span className="demo__punto" style={{ ["--x" as string]: "18%", ["--y" as string]: "30%", ["--i" as string]: 0 }} />
              <span className="demo__punto" style={{ ["--x" as string]: "76%", ["--y" as string]: "24%", ["--i" as string]: 1 }} />
              <span className="demo__punto" style={{ ["--x" as string]: "70%", ["--y" as string]: "74%", ["--i" as string]: 2 }} />
              <span className="demo__punto" style={{ ["--x" as string]: "26%", ["--y" as string]: "70%", ["--i" as string]: 3 }} />
            </div>
            <div className="demo__aviso demo__aviso--urgente">
              <b>⚡ Oferta Urgente a 4 km</b>
              <span>12 ventanas corredizas · Jamundí</span>
            </div>
          </div>
        </div>

        <div className="demo__barra-inicio" aria-hidden="true" />
      </div>

      <div className="demo__controles">
        <div className="demo__pasos" role="tablist" aria-label="Pasos de la demostración">
          {ESCENAS.map((e, i) => (
            <button
              key={e.id}
              type="button"
              role="tab"
              aria-selected={i === actual}
              className={`demo__paso${i === actual ? " demo__paso--on" : ""}${i === actual && corriendo ? " demo__paso--corre" : ""}`}
              style={{ ["--dur" as string]: `${DURACION_MS}ms` }}
              onClick={() => setActual(i)}
            >
              <span className="demo__paso-n">{i + 1}</span>
              <span className="demo__paso-t">{e.corto}</span>
              <i className="demo__paso-progreso" key={`${actual}-${corriendo}`} />
            </button>
          ))}
        </div>
        <p className="demo__leyenda" aria-live="polite">
          <b>{actual + 1}.</b> {escena.texto}
        </p>
        {!reducido && (
          <button type="button" className="demo__pausa" onClick={() => setPausado((p) => !p)} aria-pressed={pausado}>
            {pausado ? "▶ Reanudar demostración" : "❚❚ Pausar demostración"}
          </button>
        )}
      </div>
    </div>
  );
}
