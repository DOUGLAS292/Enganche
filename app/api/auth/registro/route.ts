import { randomUUID } from "node:crypto";
import { NextResponse, after } from "next/server";
import { cookies } from "next/headers";
import { query } from "@/lib/db";
import { crearSesion, limpiarTelefonoVerificado, obtenerTelefonoVerificado } from "@/lib/auth/session";
import { normalizarCiudad } from "@/lib/constants/regiones";
import { enviarEventoServidorMeta } from "@/lib/metaCapi";
import { COOKIE_REFERIDO, anotarReferido, existeCodigoInvitacion, obtenerOCrearCodigo } from "@/lib/referidos/referidos";
import { normalizarCodigoInvitacion } from "@/lib/referidos/premio";

const TIPOS_USUARIO = ["empresa", "taller", "independiente"];
const OFRECE = ["produccion", "instalacion", "ambos"];

export async function POST(request: Request) {
  // El celular SIEMPRE viene de la cookie firmada tras el OTP, nunca del
  // cuerpo de la petición — así nadie puede crear una cuenta a nombre de un
  // número que no verificó.
  const celular = await obtenerTelefonoVerificado();
  if (!celular) {
    return NextResponse.json(
      { ok: false, error: "Verifica tu celular con el código antes de registrarte." },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const tipoUsuario = String(body?.tipoUsuario ?? "");
  const ofrece = String(body?.ofrece ?? "");
  const nombre = String(body?.nombreRazonSocial ?? "").trim();
  const ciudad = normalizarCiudad(String(body?.ciudad ?? ""));
  const documento = body?.documento ? String(body.documento).trim().slice(0, 30) : null;
  const sistemaLinea = body?.sistemaLinea ? String(body.sistemaLinea).trim().slice(0, 120) : null;
  const anosExperienciaRaw = body?.anosExperiencia ? Number(body.anosExperiencia) : null;
  const anosExperiencia =
    anosExperienciaRaw !== null && Number.isInteger(anosExperienciaRaw) && anosExperienciaRaw >= 0 && anosExperienciaRaw <= 80
      ? anosExperienciaRaw
      : null;
  const aceptaTerminos = Boolean(body?.aceptaTerminos);
  // Código de quien lo invitó, escrito en el formulario (viene prellenado si
  // llegó por el enlace). Es opcional; si lo escribe y no existe, se le avisa
  // para que lo corrija, en vez de perderlo sin decir nada.
  const codigoEscrito = String(body?.codigoInvitacion ?? "").trim();

  if (
    !TIPOS_USUARIO.includes(tipoUsuario) ||
    !OFRECE.includes(ofrece) ||
    nombre.length < 2 ||
    nombre.length > 120 ||
    !ciudad
  ) {
    return NextResponse.json({ ok: false, error: "Completa los campos obligatorios." }, { status: 400 });
  }
  if (!aceptaTerminos) {
    return NextResponse.json({ ok: false, error: "Debes aceptar los términos y condiciones." }, { status: 400 });
  }

  const codigoInvitacion = codigoEscrito ? normalizarCodigoInvitacion(codigoEscrito) : null;
  if (codigoEscrito && (!codigoInvitacion || !(await existeCodigoInvitacion(codigoInvitacion)))) {
    return NextResponse.json(
      { ok: false, error: "Ese código de invitación no existe. Revísalo o deja el campo vacío." },
      { status: 400 }
    );
  }

  const existente = await query("select id from usuarios where celular = $1", [celular]);
  if (existente.rows[0]) {
    return NextResponse.json({ ok: false, error: "Este celular ya tiene una cuenta." }, { status: 409 });
  }

  let creado;
  try {
    creado = await query<{ id: string }>(
      `insert into usuarios
         (celular, tipo_usuario, nombre_razon_social, documento, ciudad, ofrece, sistema_linea, anos_experiencia, verificado, terminos_aceptados_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8, true, now())
       returning id`,
      [celular, tipoUsuario, nombre, documento, ciudad, ofrece, sistemaLinea, anosExperiencia]
    );
  } catch (err) {
    // Doble toque en "Crear cuenta": la segunda petición choca con la primera.
    const codigo = err instanceof Error && "code" in err ? (err as { code?: string }).code : undefined;
    if (codigo === "23505") {
      return NextResponse.json({ ok: false, error: "Este celular ya tiene una cuenta. Entra con tu código." }, { status: 409 });
    }
    throw err;
  }

  await crearSesion(creado.rows[0].id);
  await limpiarTelefonoVerificado();

  // Si llegó por el enlace de invitación de alguien, queda anotado como su
  // referido (el premio se da cuando complete su perfil con foto).
  // Vale el código escrito en el formulario; si no escribió nada, el que
  // dejó el enlace en este navegador.
  const store = await cookies();
  const codigoReferido = codigoInvitacion ?? store.get(COOKIE_REFERIDO)?.value;
  if (codigoReferido) {
    await anotarReferido(creado.rows[0].id, codigoReferido);
  }
  if (store.get(COOKIE_REFERIDO)) store.delete(COOKIE_REFERIDO);

  // Cada cuenta nueva sale ya con su propio enlace de invitación, sin tener
  // que abrir la pantalla "Invita y gana" primero. Si falla, se crea después.
  try {
    await obtenerOCrearCodigo(creado.rows[0].id);
  } catch (err) {
    console.error("[Enganche] No se pudo crear el código de invitación al registrar:", err);
  }

  // Registro para Meta también desde el servidor (API de conversiones). El
  // navegador manda el mismo evento con este eventId y Meta lo cuenta una
  // sola vez. Va después de responder, para no demorar el registro.
  const eventIdMeta = randomUUID();
  const usuarioId = creado.rows[0].id;
  after(() =>
    enviarEventoServidorMeta({
      request,
      evento: "CompleteRegistration",
      eventId: eventIdMeta,
      usuarioId,
      datos: { content_name: tipoUsuario },
    })
  );

  return NextResponse.json({ ok: true, eventIdMeta });
}
