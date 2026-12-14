import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "crypto";
import { extraerEstados, extraerMensajes, tokenCoincide, verificarFirmaMeta } from "./entrantes";

const SECRETO = "secreto-de-prueba";
const firmar = (cuerpo: string, secreto = SECRETO) => `sha256=${createHmac("sha256", secreto).update(cuerpo).digest("hex")}`;

test("acepta la firma correcta de Meta", () => {
  const cuerpo = JSON.stringify({ hola: "mundo" });
  assert.equal(verificarFirmaMeta(cuerpo, firmar(cuerpo), SECRETO), true);
});

test("rechaza firma ausente, mal formada, de otro secreto o de otro cuerpo", () => {
  const cuerpo = "{}";
  assert.equal(verificarFirmaMeta(cuerpo, null, SECRETO), false);
  assert.equal(verificarFirmaMeta(cuerpo, "sha256=abc", SECRETO), false);
  assert.equal(verificarFirmaMeta(cuerpo, firmar(cuerpo, "otro"), SECRETO), false);
  assert.equal(verificarFirmaMeta('{"x":1}', firmar(cuerpo), SECRETO), false);
  assert.equal(verificarFirmaMeta(cuerpo, firmar(cuerpo), ""), false);
});

test("token: solo coincide exacto y nunca vacío", () => {
  assert.equal(tokenCoincide("abc", "abc"), true);
  assert.equal(tokenCoincide("abc", "abd"), false);
  assert.equal(tokenCoincide("", ""), false);
  assert.equal(tokenCoincide("abc", undefined), false);
});

const aviso = {
  object: "whatsapp_business_account",
  entry: [
    {
      changes: [
        {
          field: "messages",
          value: {
            metadata: { phone_number_id: "tel-1" },
            contacts: [{ wa_id: "573001112233", profile: { name: "Carlos" } }],
            messages: [
              { id: "wamid.1", from: "573001112233", timestamp: "1700000000", type: "text", text: { body: "Hola, no me llega el código" } },
              { id: "wamid.2", from: "573001112233", timestamp: "1700000060", type: "button", button: { text: "Necesito ayuda" } },
              { id: "wamid.3", from: "573001112233", timestamp: "1700000120", type: "image" },
            ],
            statuses: [
              { id: "wamid.enviado", status: "delivered" },
              { id: "wamid.malo", status: "failed", errors: [{ code: 131026 }] },
            ],
          },
        },
      ],
    },
  ],
};

test("extrae los mensajes con celular, nombre, tipo y texto", () => {
  const m = extraerMensajes(aviso);
  assert.equal(m.length, 3);
  assert.deepEqual(
    { wamid: m[0].wamid, celular: m[0].celular, nombre: m[0].nombre, tipo: m[0].tipo, texto: m[0].texto, tel: m[0].telefonoNegocioId },
    { wamid: "wamid.1", celular: "+573001112233", nombre: "Carlos", tipo: "text", texto: "Hola, no me llega el código", tel: "tel-1" }
  );
  assert.equal(m[0].recibidoEn.toISOString(), "2023-11-14T22:13:20.000Z");
  assert.equal(m[1].texto, "Necesito ayuda");
  assert.equal(m[2].texto, null);
});

test("extrae los estados de los avisos enviados", () => {
  assert.deepEqual(extraerEstados(aviso), [
    { wamid: "wamid.enviado", estado: "delivered", codigoError: null },
    { wamid: "wamid.malo", estado: "failed", codigoError: "131026" },
  ]);
});

test("ignora lo que no es de WhatsApp Business", () => {
  assert.deepEqual(extraerMensajes({ object: "page", entry: aviso.entry }), []);
  assert.deepEqual(extraerMensajes({}), []);
});
