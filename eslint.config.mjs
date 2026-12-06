import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    // Patrón válido (leer APIs del navegador al montar); se deja como aviso, no bloquea.
    rules: { "react-hooks/set-state-in-effect": "warn" },
  },
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "public/**"] },
];

export default config;
