import Link from "next/link";
import type { CSSProperties } from "react";
import { formatCOP } from "@/lib/format";
import { URGENTE_GRATIS_HASTA, urgenteEsGratis, valorUrgenteVigente } from "@/lib/pagos/precioUrgente";
import InstalarApp from "./InstalarApp";
import DemoCelular from "./DemoCelular";
import RevelarAlBajar from "./RevelarAlBajar";

// Página de presentación para quien todavía no ha iniciado sesión.
// Todo el contenido refleja las reglas reales de la plataforma
// (comisión 3% solo al ejecutor, 30 días sin comisión desde el primer
// trabajo completado, valor justo con mínimo por m², Urgente con aviso inmediato
// al celular a ejecutores a 10 km que activaron los avisos). Si una regla
// cambia en el código, actualizar aquí.

const ESPECIALIDADES = [
  "Ventanería",
  "Puertas",
  "Fachadas",
  "Divisiones de baño",
  "Vitrinas",
  "Producción",
  "Instalación",
];

const PASOS = [
  { n: "01", t: "Publica", d: "Qué necesitas, cantidad, plazo y el valor que pagas." },
  { n: "02", t: "Recibe postulaciones", d: "Se postulan quienes aceptan tu valor, los más cercanos primero." },
  { n: "03", t: "Elige y coordina", d: "Revisa historial y calificaciones. Los celulares se revelan en el chat al elegir." },
  { n: "04", t: "Completa y califica", d: "Ambos se califican. Tu reputación crece con cada trabajo." },
];

const VALORES = [
  { ico: "🤝", t: "Palabra que se cumple", d: "Lo acordado queda escrito en el chat, de lado y lado." },
  { ico: "⭐", t: "Respeto entre colegas", d: "Calificaciones honestas después de cada trabajo." },
  { ico: "🛠️", t: "Trabajo bien hecho", d: "30 días de garantía y una reputación que todos ven." },
  { ico: "💪", t: "El oficio se valora", d: "Quien publica pone un valor justo, acorde al mercado, y se postula quien lo acepta." },
];

// Red del gremio: Enganche al centro y los oficios alrededor, unidos por
// hilos con pulsos de luz (decorativo; se queda quieta con "reducir movimiento").
const NODOS = [
  { t: "Talleres", x: 50, y: 9 },
  { t: "Instaladores", x: 88, y: 30 },
  { t: "Vidrieros", x: 86, y: 72 },
  { t: "Constructoras", x: 50, y: 92 },
  { t: "Aluminieros", x: 13, y: 72 },
  { t: "Empresas", x: 13, y: 30 },
];

function Red() {
  return (
    <div className="landing__red-gremio" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {NODOS.map((n, i) => (
          <line key={`c${i}`} className="landing__hilo" x1="50" y1="50" x2={n.x} y2={n.y} style={{ ["--i" as string]: i } as CSSProperties} />
        ))}
        {NODOS.map((n, i) => {
          const m = NODOS[(i + 1) % NODOS.length];
          return <line key={`a${i}`} className="landing__hilo landing__hilo--anillo" x1={n.x} y1={n.y} x2={m.x} y2={m.y} />;
        })}
      </svg>
      <span className="landing__nodo landing__nodo--centro">
        Enganche<b>.</b>
      </span>
      {NODOS.map((n, i) => (
        <span
          key={n.t}
          className="landing__nodo"
          style={{ left: `${n.x}%`, top: `${n.y}%`, ["--i" as string]: i } as CSSProperties}
        >
          {n.t}
        </span>
      ))}
    </div>
  );
}

const trazo = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

function Check() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" {...trazo} strokeWidth={2.6}>
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

function Redes({ compacta = false }: { compacta?: boolean }) {
  return (
    <div className={`landing__redes${compacta ? " landing__redes--compacta" : ""}`}>
      <a className="landing__red landing__red--fb" href="https://www.facebook.com/EnganchaApp" target="_blank" rel="noopener noreferrer" aria-label="Facebook">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.8v3h2.6V21h3.1z"/></svg>
        <span>Facebook</span>
      </a>
      <a className="landing__red landing__red--ig" href="https://www.instagram.com/enganche.app" target="_blank" rel="noopener noreferrer" aria-label="Instagram">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5v-9A4.5 4.5 0 0 1 7.5 3zm0 1.8A2.7 2.7 0 0 0 4.8 7.5v9a2.7 2.7 0 0 0 2.7 2.7h9a2.7 2.7 0 0 0 2.7-2.7v-9a2.7 2.7 0 0 0-2.7-2.7h-9zM12 7.8a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4zm0 1.8a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8zm4.6-3.1a1 1 0 1 1 0 2 1 1 0 0 1 0-2z"/></svg>
        <span>Instagram</span>
      </a>
      <a className="landing__red landing__red--tt" href="https://www.tiktok.com/@enganche.app" target="_blank" rel="noopener noreferrer" aria-label="TikTok">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M16.6 3c.3 2.4 1.7 3.9 4 4.1v3c-1.4.1-2.7-.3-4-1.1v5.9c0 3.7-2.6 5.9-5.6 5.9-3 0-5.4-2.3-5.4-5.4 0-3.3 2.7-5.7 6.1-5.3v3.1c-1.7-.4-3 .6-3 2.1 0 1.2.9 2.2 2.2 2.2 1.4 0 2.3-1 2.3-2.6V3h3.4z"/></svg>
        <span>TikTok</span>
      </a>
    </div>
  );
}

export default function Landing() {
  const urgenteGratis = urgenteEsGratis();
  const precioUrgente = urgenteGratis ? "Gratis" : formatCOP(valorUrgenteVigente());

  return (
    <div className="landing">
      <header className="landing__barra">
        <Link href="/" className="landing__marca">
          Enganche<span>.</span>
        </Link>
        <div className="landing__barra-der">
          <Redes compacta />
          <Link href="/entrar" className="landing__entrar">
            Entrar
          </Link>
        </div>
      </header>

      {/* ---------- HERO ---------- */}
      <section className="landing__hero">
        <div className="landing__vidrios" aria-hidden="true">
          <span /> <span /> <span /> <span />
        </div>
        <div className="landing__hero-texto">
          <span className="chip-tecnico">Sistemas de aluminio y vidrio · Colombia</span>
          <h1 className="landing__titulo">
            <span className="landing__linea">Todo el gremio</span>{" "}
            <span className="landing__linea">del aluminio y vidrio,</span>{" "}
            <em className="landing__linea">enganchado.</em>
          </h1>
          <p className="landing__bajada">
            Publica lo que necesitas producir o instalar, con tu precio. Talleres, empresas e independientes
            cerca de ti se postulan. Tú eliges con quién trabajar.
          </p>
          <div className="landing__ctas">
            <Link href="/entrar" className="landing__cta">
              Entrar gratis
              <svg width="22" height="22" viewBox="0 0 24 24" {...trazo} strokeWidth={2.5}>
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Link>
            <a href="#como" className="landing__cta-sec">
              Cómo funciona
            </a>
          </div>
          <ul className="landing__confianza">
            <li>Solo tu celular, sin contraseñas</li>
            <li>Tu número oculto hasta elegir</li>
            <li>Todo Colombia</li>
          </ul>
          <InstalarApp />
        </div>

        <div className="landing__demo-col">
          <DemoCelular />
        </div>
      </section>

      {/* ---------- FRANJA ---------- */}
      <div className="landing__franja" aria-hidden="true">
        <div className="landing__franja-pista">
          {[...ESPECIALIDADES, ...ESPECIALIDADES].map((e, i) => (
            <span key={i}>
              {e.toUpperCase()} <b>✦</b>
            </span>
          ))}
        </div>
      </div>

      {/* ---------- CÓMO FUNCIONA ---------- */}
      <section id="como" className="landing__seccion">
        <h2 className="landing__h2">De la oferta al trabajo cerrado</h2>
        <p className="landing__p">
          Lo que hoy se pierde en grupos de WhatsApp y Facebook, ahora con orden, historial y confianza.
        </p>
        <div className="landing__pasos" data-revelar>
          {PASOS.map((p) => (
            <div key={p.n} className="landing__paso">
              <span className="landing__paso-n">{p.n}</span>
              <h3>{p.t}</h3>
              <p>{p.d}</p>
            </div>
          ))}
          <div className="landing__paso landing__paso--oscuro">
            <span className="landing__paso-n">30</span>
            <h3>Días de garantía</h3>
            <p>Si aparece un problema, se reporta desde el chat. Quien responde por su trabajo gana reputación.</p>
          </div>
        </div>
      </section>

      {/* ---------- HERMANDAD ---------- */}
      <section className="landing__seccion" id="gremio">
        <div className="landing__hermandad" data-revelar>
          <div className="landing__hermandad-texto">
            <span className="landing__kicker">HERMANDAD DEL GREMIO</span>
            <h2 className="landing__h2 landing__h2--claro">
              Solos somos un taller. <em>Juntos somos el gremio.</em>
            </h2>
            <p className="landing__p landing__p--claro">
              Enganche nace para que el que produce, el que instala y el que contrata se encuentren, se apoyen y
              crezcan juntos. Cuando a un colega le sobra trabajo, otro colega lo saca adelante. Así el trabajo se
              queda en el gremio.
            </p>
            <ul className="landing__valores">
              {VALORES.map((v, i) => (
                <li key={v.t} style={{ ["--i" as string]: i } as CSSProperties}>
                  <span className="landing__valor-ico" aria-hidden="true">{v.ico}</span>
                  <span>
                    <strong>{v.t}</strong>
                    {v.d}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <Red />
        </div>
      </section>

      {/* ---------- PARA QUIÉN ---------- */}
      <section className="landing__seccion">
        <h2 className="landing__h2">
          Tres formas de <span className="landing__azul">engancharte</span>
        </h2>
        <div className="landing__perfiles" data-revelar>
          <div className="landing__perfil">
            <div className="landing__perfil-vidrio" />
            <h3>Talleres</h3>
            <p>Llena tu planta con trabajos de producción y consigue instaladores cuando la obra aprieta.</p>
          </div>
          <div className="landing__perfil">
            <div className="landing__perfil-vidrio landing__perfil-vidrio--b" />
            <h3>Empresas y constructoras</h3>
            <p>Publica tu obra con tu presupuesto y elige entre postulantes con historial visible.</p>
          </div>
          <div className="landing__perfil">
            <div className="landing__perfil-vidrio landing__perfil-vidrio--c" />
            <h3>Independientes</h3>
            <p>Instaladores, vidrieros y aluminieros: postúlate a trabajos cerca y construye tu reputación.</p>
          </div>
        </div>
      </section>

      {/* ---------- VALOR JUSTO + NIVELES ---------- */}
      <section className="landing__seccion">
        <div className="landing__precio" data-revelar>
          <div>
            <span className="landing__kicker">VALOR JUSTO</span>
            <h2 className="landing__h2 landing__h2--claro">Tú pones el precio.</h2>
            <p className="landing__p landing__p--claro">
              Quien publica define un valor justo, acorde al mercado, y Enganche protege un mínimo por metro cuadrado. Los postulantes lo aceptan o no: nadie compite bajando precios.
            </p>
          </div>
          <div className="landing__niveles">
            <p className="landing__niveles-t">CADA OFERTA LLEVA SU NIVEL</p>
            <div className="landing__nivel">
              <b>1</b>
              <span>
                <strong>Tradicional</strong>La línea de siempre, la de mayor volumen del gremio.
              </span>
            </div>
            <div className="landing__nivel">
              <b>2</b>
              <span>
                <strong>Superior / Universal</strong>Líneas de gama media, más técnicas.
              </span>
            </div>
            <div className="landing__nivel landing__nivel--acento">
              <b>3</b>
              <span>
                <strong>Especializada</strong>Alta gama, institucional y fachadas especiales.
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- COBRO ---------- */}
      <section className="landing__seccion">
        <h2 className="landing__h2 landing__centro">Solo pagas si trabajas</h2>
        <p className="landing__p landing__centro">Registrarte, publicar y postularte no cuesta nada.</p>
        <div className="landing__cobros" data-revelar>
          <div className="landing__cobro">
            <p className="landing__cobro-t">Usar Enganche</p>
            <p className="landing__cobro-v">$0</p>
            <ul>
              <li><Check />Crear tu perfil</li>
              <li><Check />Publicar ofertas</li>
              <li><Check />Postularte y chatear</li>
            </ul>
          </div>
          <div className="landing__cobro landing__cobro--oscuro">
            <p className="landing__cobro-t">Comisión</p>
            <p className="landing__cobro-v landing__naranja">3%</p>
            <ul>
              <li><Check />Solo quien ejecuta el trabajo</li>
              <li><Check />Solo cuando se completa</li>
              <li><Check />Tus primeros 30 días desde tu primer trabajo, sin comisión</li>
              <li><Check />El pago del trabajo va directo entre ustedes</li>
            </ul>
          </div>
          <div className="landing__cobro landing__cobro--borde">
            <p className="landing__cobro-t">⚡ Urgente (opcional)</p>
            <p className="landing__cobro-v">{precioUrgente}</p>
            <ul>
              {urgenteGratis && <li><Check />Hasta el {URGENTE_GRATIS_HASTA}</li>}
              <li><Check />Aviso inmediato en el celular</li>
              <li><Check />A ejecutores cerca de tu obra</li>
              <li><Check />Insignia Urgente en tu oferta</li>
            </ul>
          </div>
        </div>
      </section>

      {/* ---------- CTA FINAL ---------- */}
      <section className="landing__seccion">
        <div className="landing__final" data-revelar>
          <h2>Engánchate hoy. Es gratis.</h2>
          <p>Solo necesitas tu celular. Te llega un código y listo: sin contraseñas, sin complicaciones.</p>
          <Link href="/entrar" className="landing__cta landing__cta--oscuro">
            Entrar gratis
          </Link>
        </div>
      </section>

      <RevelarAlBajar />
      <footer className="landing__pie">
        <p className="landing__marca">
          Enganche<span>.</span>
        </p>
        <p>
          <a href="mailto:Enganche.App.Contacto@gmail.com">Enganche.App.Contacto@gmail.com</a>
        </p>
        <Redes />
        <p>
          <Link href="/terminos">Términos y condiciones</Link> · <Link href="/privacidad">Política de privacidad</Link>
        </p>
      </footer>
    </div>
  );
}
