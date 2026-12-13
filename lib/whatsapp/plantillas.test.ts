import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AVISOS,
  claveIdempotencia,
  decidirCupo,
  destinoMeta,
  errorBloqueaPlantilla,
  limiteDiario,
  limpiarParametro,
  nombrePlantilla,
  plantillaUsable,
  prepararParametros,
} from "./plantillas";

test("whatsapp: cada aviso tiene su variable de entorno, sin repetir", () => {
  const variables = Object.values(AVISOS).map((a) => a.variableEntorno);
  assert.equal(new Set(variables).size, variables.length);
  for (const v of variables) assert.match(v, /^WHATSAPP_AVISO_[A-Z_]+_TEMPLATE$/);
});

test("whatsapp: número de variables igual al de las plantillas creadas en Meta", () => {
  assert.equal(AVISOS.postulantes_esperando.variables, 3);
  assert.equal(AVISOS.oferta_por_vencer.variables, 2);
  assert.equal(AVISOS.oferta_urgente_cerca.variables, 2);
  assert.equal(AVISOS.urgente_confirmado.variables, 1);
  assert.equal(AVISOS.comision_pendiente.variables, 2);
  assert.equal(AVISOS.comision_rechazada.variables, 2);
  assert.equal(AVISOS.solicitud_urgente.variables, 2);
  assert.equal(AVISOS.nueva_postulacion.variables, 1);
  assert.equal(AVISOS.fuiste_elegido.variables, 1);
  assert.equal(AVISOS.mensaje_nuevo.variables, 0);
});

test("whatsapp: sin variable de entorno, el aviso queda apagado", () => {
  assert.equal(nombrePlantilla("nueva_postulacion", {}), null);
  assert.equal(nombrePlantilla("nueva_postulacion", { WHATSAPP_AVISO_NUEVA_POSTULACION_TEMPLATE: "  " }), null);
  assert.equal(
    nombrePlantilla("nueva_postulacion", { WHATSAPP_AVISO_NUEVA_POSTULACION_TEMPLATE: "enganche_nueva_postulacion" }),
    "enganche_nueva_postulacion"
  );
  // Un nombre con caracteres que Meta no acepta se trata como no configurado.
  assert.equal(nombrePlantilla("nueva_postulacion", { WHATSAPP_AVISO_NUEVA_POSTULACION_TEMPLATE: "Enganche Nueva" }), null);
});

test("whatsapp: límite diario por defecto con margen bajo los 250 de Meta", () => {
  assert.equal(limiteDiario({}), 230);
  assert.equal(limiteDiario({ WHATSAPP_LIMITE_DIARIO: "900" }), 900);
  assert.equal(limiteDiario({ WHATSAPP_LIMITE_DIARIO: "abc" }), 230);
  assert.equal(limiteDiario({ WHATSAPP_LIMITE_DIARIO: "-5" }), 230);
});

test("whatsapp: parámetros sin saltos de línea, tabs ni muchos espacios, y nunca vacíos", () => {
  assert.equal(limpiarParametro("Ventanas\ncorredizas\t piso 3"), "Ventanas corredizas  piso 3");
  assert.equal(limpiarParametro("a      b"), "a   b");
  assert.equal(limpiarParametro("x".repeat(500)).length, 200);
  assert.deepEqual(prepararParametros("oferta_por_vencer", ["Fachada", "13"]), ["Fachada", "13"]);
  assert.equal(prepararParametros("oferta_por_vencer", ["Fachada"]), null);
  assert.equal(prepararParametros("oferta_por_vencer", ["  ", "13"]), null);
  assert.deepEqual(prepararParametros("mensaje_nuevo", []), []);
});

test("whatsapp: solo celulares colombianos válidos", () => {
  assert.equal(destinoMeta("+573001234567"), "573001234567");
  assert.equal(destinoMeta("+571234567"), null);
  assert.equal(destinoMeta(""), null);
});

test("whatsapp: clave anti-duplicados, con ventana opcional", () => {
  assert.equal(claveIdempotencia(["elegido", "pub1", "+57300"]), "elegido:pub1:+57300");
  const h = 60 * 60 * 1000;
  const a = claveIdempotencia(["m", "p"], 2 * h, 10 * h);
  const b = claveIdempotencia(["m", "p"], 2 * h, 11 * h);
  const c = claveIdempotencia(["m", "p"], 2 * h, 12 * h);
  assert.equal(a, b);
  assert.notEqual(b, c);
});

test("whatsapp: solo plantillas aprobadas, de utilidad y en español", () => {
  assert.equal(plantillaUsable({ status: "APPROVED", category: "UTILITY", language: "es" }), true);
  assert.equal(plantillaUsable({ status: "APPROVED", category: "MARKETING", language: "es" }), false);
  assert.equal(plantillaUsable({ status: "PENDING", category: "UTILITY", language: "es" }), false);
  assert.equal(plantillaUsable({ status: "APPROVED", category: "UTILITY", language: "es_CO" }), false);
  assert.equal(plantillaUsable(null), false);
});

test("whatsapp: cupo diario, cupo de masivos y máximo por persona", () => {
  const base = { tipo: "personal" as const, personasDistintas24h: 0, personaYaContactada24h: false, enviosAEstaPersona24h: 0, limite: 230 };
  assert.equal(decidirCupo(base), "ok");
  assert.equal(decidirCupo({ ...base, personasDistintas24h: 230 }), "limite_diario");
  // A alguien ya contactado hoy se le puede volver a escribir sin gastar cupo.
  assert.equal(decidirCupo({ ...base, personasDistintas24h: 230, personaYaContactada24h: true, enviosAEstaPersona24h: 1 }), "ok");
  assert.equal(decidirCupo({ ...base, enviosAEstaPersona24h: 6, personaYaContactada24h: true }), "limite_persona");
  assert.equal(decidirCupo({ ...base, tipo: "masivo", personasDistintas24h: 115 }), "limite_masivo");
  assert.equal(decidirCupo({ ...base, tipo: "masivo", personasDistintas24h: 114 }), "ok");
});

test("whatsapp: errores de Meta que apagan la plantilla un rato", () => {
  assert.equal(errorBloqueaPlantilla(132001), true); // no existe
  assert.equal(errorBloqueaPlantilla(132015), true); // pausada
  assert.equal(errorBloqueaPlantilla(131026), false); // número no recibe mensajes
  assert.equal(errorBloqueaPlantilla(undefined), false);
});
