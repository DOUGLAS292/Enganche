#!/usr/bin/env node
// Envía una venta con anticipo a la integración de Enganche
// (POST /api/integraciones/ventas), que publica sus dos ofertas:
// producción en el taller propio e instalación después.
//
// Uso:
//   node scripts/publicar-venta.mjs venta.json            → solo simula (no publica)
//   node scripts/publicar-venta.mjs venta.json --publicar  → publica
//
// Variables de entorno (nunca en el repositorio):
//   INTEGRACION_VENTAS_SECRETO  la misma clave configurada en Vercel
//   ENGANCHE_URL                opcional, por defecto https://enganchecolombia.com
//
// El formato de venta.json está en docs/INTEGRACION_VENTAS.md. Si la venta
// ya se había publicado, Enganche devuelve las ofertas existentes y no
// duplica nada, así que el script se puede correr de nuevo sin riesgo.

import { readFile } from "node:fs/promises";

const [archivo, ...banderas] = process.argv.slice(2);
const publicar = banderas.includes("--publicar");
const secreto = process.env.INTEGRACION_VENTAS_SECRETO?.trim();
const base = (process.env.ENGANCHE_URL || "https://enganchecolombia.com").replace(/\/+$/, "");

if (!archivo) {
  console.error("Uso: node scripts/publicar-venta.mjs venta.json [--publicar]");
  process.exit(2);
}
if (!secreto) {
  console.error("Falta la variable de entorno INTEGRACION_VENTAS_SECRETO.");
  process.exit(2);
}

const venta = JSON.parse(await readFile(archivo, "utf8"));
const respuesta = await fetch(`${base}/api/integraciones/ventas`, {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${secreto}` },
  body: JSON.stringify({ venta, simular: !publicar }),
});
const datos = await respuesta.json().catch(() => ({ ok: false, error: `Respuesta ${respuesta.status} sin JSON` }));

console.log(JSON.stringify(datos, null, 2));
process.exit(respuesta.ok && datos.ok ? 0 : 1);
