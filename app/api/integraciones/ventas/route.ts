import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { armarOfertasVenta, type VentaParaOfertas } from "@/lib/integraciones/ofertasVenta";
import { crearPublicacion } from "@/lib/publicaciones/crear";
import { validarCamposOferta } from "@/lib/validation/oferta";

// Integración de ventas: un sistema externo de confianza (el que lleva las
// ventas de una cuenta autora) manda una venta con anticipo y Enganche
// publica sus dos ofertas, producción e instalación, a nombre de esa cuenta.
//
// Seguridad:
// - Solo responde con el secreto INTEGRACION_VENTAS_SECRETO en el
//   encabezado Authorization ("Bearer …"), comparado en tiempo constante.
// - La cuenta dueña de las ofertas la fija el servidor con
//   INTEGRACION_VENTAS_USUARIO_ID; quien llama no puede elegir a nombre de
//   quién publica.
// - Cada oferta pasa por crearPublicacion: las mismas validaciones, mínimo
//   por m², filtro de contacto en las notas y límite diario de la pantalla
//   "Publicar una oferta". Nada se inserta directo.
// - Una misma venta no se publica dos veces: si ya existe una oferta de ese
//   autor con esa referencia y ese tipo, se devuelve la existente.
// Con { "simular": true } arma y valida las dos ofertas sin publicar nada.

function coincideSecreto(recibido: string, esperado: string): boolean {
  const bufRecibido = Buffer.from(recibido);
  const bufEsperado = Buffer.from(esperado);
  if (bufRecibido.length !== bufEsperado.length) return false;
  return timingSafeEqual(bufRecibido, bufEsperado);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const secreto = process.env.INTEGRACION_VENTAS_SECRETO?.trim();
  const autorId = process.env.INTEGRACION_VENTAS_USUARIO_ID?.trim();
  const auth = request.headers.get("authorization");
  if (!secreto || secreto.length < 32 || !auth || !coincideSecreto(auth, `Bearer ${secreto}`)) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 });
  }
  if (!autorId || !UUID.test(autorId)) {
    return NextResponse.json({ ok: false, error: "La integración no tiene cuenta autora configurada." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const venta = body?.venta as VentaParaOfertas | undefined;
  const simular = body?.simular === true;
  if (!venta) {
    return NextResponse.json({ ok: false, error: "Falta la venta." }, { status: 400 });
  }

  const armado = armarOfertasVenta(venta);
  if (!armado.ok) {
    return NextResponse.json({ ok: false, error: armado.error }, { status: 400 });
  }

  if (simular) {
    const revision = armado.ofertas.map((oferta) => {
      const validacion = validarCamposOferta(oferta, oferta.tipoTrabajo);
      return { oferta, valida: validacion.ok, error: validacion.ok ? null : validacion.error };
    });
    return NextResponse.json({ ok: true, simulacion: true, ofertas: revision });
  }

  const autor = await query<{ id: string }>("select id from usuarios where id = $1", [autorId]);
  if (!autor.rows[0]) {
    return NextResponse.json({ ok: false, error: "La cuenta autora configurada no existe." }, { status: 503 });
  }

  const referencia = venta.referencia.trim().slice(0, 100);
  const resultados: { tipoTrabajo: string; id: string; existente: boolean }[] = [];

  for (const oferta of armado.ofertas) {
    const existente = await query<{ id: string }>(
      "select id from publicaciones where autor_id = $1 and tipo_trabajo = $2 and referencia_externa = $3 limit 1",
      [autorId, oferta.tipoTrabajo, referencia]
    );
    if (existente.rows[0]) {
      resultados.push({ tipoTrabajo: oferta.tipoTrabajo, id: existente.rows[0].id, existente: true });
      continue;
    }
    const creada = await crearPublicacion(autorId, oferta, { referenciaExterna: referencia });
    if (!creada.ok) {
      return NextResponse.json(
        { ok: false, error: `${oferta.tipoTrabajo}: ${creada.error}`, publicadas: resultados },
        { status: creada.status }
      );
    }
    resultados.push({ tipoTrabajo: oferta.tipoTrabajo, id: creada.id, existente: false });
  }

  return NextResponse.json({ ok: true, publicadas: resultados });
}
