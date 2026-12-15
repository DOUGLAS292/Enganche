import type { Metadata, Viewport } from "next";
import { Manrope, Unbounded, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";
import NavInferior from "./NavInferior";
import RegistrarServiceWorker from "./RegistrarServiceWorker";
import MetaPixel from "./MetaPixel";
import BotonWhatsApp from "./BotonWhatsApp";

// Gilroy es la tipografía oficial de La Ventanería (manual de identidad
// LV-MKT-001), pero no está disponible como fuente libre/CDN — el manual
// exige no sustituirla arbitrariamente en piezas oficiales de marca. Manrope
// se usa aquí como reemplazo temporal del cuerpo de texto por ser geométrica
// y de peso similar; cuando Douglas entregue los archivos de Gilroy, se
// reemplaza por esa. Unbounded viste los titulares/wordmark ("Enganche
// Vidriado") y IBM Plex Mono las cifras, ciudades y precios, como en las
// fichas técnicas reales de la empresa.
const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
});

const unbounded = Unbounded({
  subsets: ["latin"],
  weight: ["500", "700", "800"],
  variable: "--font-display",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Enganche",
  description:
    "Marketplace de demanda para producción e instalación de sistemas de aluminio y vidrio.",
  manifest: "/manifest.json",
  applicationName: "Enganche",
  appleWebApp: {
    capable: true,
    title: "Enganche",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-180.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#04253A",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Solo leemos la cookie firmada (sin consultar la base de datos) para
  // decidir si mostrar la barra inferior de navegación tipo app.
  const conSesion = Boolean(await obtenerUsuarioIdDeSesion());

  return (
    <html lang="es" className={`${manrope.variable} ${unbounded.variable} ${plexMono.variable}`}>
      <body>
        {children}
        {conSesion && <NavInferior />}
        {process.env.SOPORTE_WHATSAPP_PUBLICO && (
          <BotonWhatsApp numero={process.env.SOPORTE_WHATSAPP_PUBLICO} conNavInferior={conSesion} />
        )}
        <RegistrarServiceWorker />
        <MetaPixel />
      </body>
    </html>
  );
}
