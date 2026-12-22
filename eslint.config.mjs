import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    // Patrón válido (leer APIs del navegador al montar); se deja como aviso, no bloquea.
    rules: { "react-hooks/set-state-in-effect": "warn" },
  },
  // marketing/ guarda scripts sueltos de producción de videos (Node CommonJS), no código de la app.
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "public/**", "marketing/**"] },
];

export default config;
