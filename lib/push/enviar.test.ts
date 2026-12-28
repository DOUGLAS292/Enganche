import { test } from "node:test";
import assert from "node:assert/strict";
import { endpointPermitido, enviarPushAUsuarios, type DependenciasPush } from "./enviar";

test("push: solo servicios de notificaciones de navegadores, siempre por https", () => {
  assert.equal(endpointPermitido("https://fcm.googleapis.com/fcm/send/abc"), true);
  assert.equal(endpointPermitido("https://updates.push.services.mozilla.com/wpush/v2/abc"), true);
  assert.equal(endpointPermitido("https://web.push.apple.com/abc"), true);
  assert.equal(endpointPermitido("http://fcm.googleapis.com/x"), false);
  assert.equal(endpointPermitido("https://evil.com/fcm.googleapis.com"), false);
  assert.equal(endpointPermitido("https://fcm.googleapis.com.evil.com/x"), false);
  assert.equal(endpointPermitido("https://169.254.169.254/latest"), false);
  assert.equal(endpointPermitido("no es url"), false);
});

// Base de datos y servicios de notificaciones simulados: nada sale a la red.
const aviso = { titulo: "Prueba", cuerpo: "Hola" };

function escenario(dispositivos: number, resultado: (i: number) => "ok" | number | "red" = () => "ok", opciones: { fallasAlBuscar?: number; endpoint?: string } = {}) {
  const consultas: { sql: string; params: unknown[] }[] = [];
  let fallasAlBuscar = opciones.fallasAlBuscar ?? 0;
  let enCurso = 0;
  const medidas = { enviados: 0, maximoALaVez: 0 };
  const deps: DependenciasPush = {
    query: async <T,>(sql: string, params: unknown[] = []) => {
      consultas.push({ sql, params });
      if (!sql.startsWith("select")) return { rows: [] };
      if (fallasAlBuscar-- > 0) throw new Error("timeout exceeded when trying to connect");
      return {
        rows: Array.from({ length: dispositivos }, (_, i) => ({
          id: `s${i}`,
          endpoint: opciones.endpoint ?? "https://fcm.googleapis.com/fcm/send/prueba",
          p256dh: "p",
          auth: "a",
        })) as T[],
      };
    },
    enviar: async (s) => {
      medidas.enviados++;
      medidas.maximoALaVez = Math.max(medidas.maximoALaVez, ++enCurso);
      await new Promise((r) => setTimeout(r, 1));
      enCurso--;
      const r = resultado(Number(s.id.slice(1)));
      if (r === "red") throw new Error("sin red");
      if (r !== "ok") throw Object.assign(new Error("rechazado"), { statusCode: r });
    },
  };
  return { deps, consultas, medidas };
}

const personas = (n: number) => Array.from({ length: n }, (_, i) => `u${i}`);

test("avisar a miles de personas usa siempre dos consultas, no una por persona", async () => {
  const { deps, consultas, medidas } = escenario(500);
  const r = await enviarPushAUsuarios(personas(3000), aviso, deps);
  assert.deepEqual(r, { dispositivos: 500, entregados: 500 });
  assert.equal(consultas.length, 2);
  assert.equal(medidas.enviados, 500);
  assert.ok(medidas.maximoALaVez <= 20);
});

test("sin destinatarios no toca la base", async () => {
  const { deps, consultas } = escenario(3);
  assert.deepEqual(await enviarPushAUsuarios([], aviso, deps), { dispositivos: 0, entregados: 0 });
  assert.equal(consultas.length, 0);
});

test("un dispositivo que falla no frena a los demás, y cada resultado se anota donde toca", async () => {
  const { deps, consultas } = escenario(4, (i) => (["ok", 410, 500, "red"] as const)[i]);
  assert.deepEqual(await enviarPushAUsuarios(personas(4), aviso, deps), { dispositivos: 4, entregados: 1 });
  const [, entregada, vencida, fallo, limpieza] = consultas;
  assert.match(entregada.sql, /set fallos = 0/);
  assert.deepEqual(entregada.params, [["s0"]]);
  assert.match(vencida.sql, /^delete/);
  assert.deepEqual(vencida.params, [["s1"]]);
  assert.match(fallo.sql, /fallos \+ 1/);
  assert.deepEqual(fallo.params, [["s2", "s3"]]);
  assert.deepEqual(limpieza.params, [["s2", "s3"], 5]);
});

test("una dirección que no es de un servicio de notificaciones se borra sin enviarle nada", async () => {
  const { deps, consultas, medidas } = escenario(1, () => "ok", { endpoint: "https://interno.example/x" });
  assert.deepEqual(await enviarPushAUsuarios(personas(1), aviso, deps), { dispositivos: 1, entregados: 0 });
  assert.equal(medidas.enviados, 0);
  assert.match(consultas[1].sql, /^delete/);
});

test("si la base falla una vez al buscar, reintenta; si falla dos, no lanza error", async () => {
  const una = escenario(2, () => "ok", { fallasAlBuscar: 1 });
  assert.deepEqual(await enviarPushAUsuarios(personas(2), aviso, una.deps), { dispositivos: 2, entregados: 2 });
  const dos = escenario(2, () => "ok", { fallasAlBuscar: 2 });
  assert.deepEqual(await enviarPushAUsuarios(personas(2), aviso, dos.deps), { dispositivos: 0, entregados: 0 });
});
