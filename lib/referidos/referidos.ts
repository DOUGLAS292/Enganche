import { query, conTransaccion } from "@/lib/db";
import { PREMIO_POR_REFERIDO, generarCodigoInvitacion, normalizarCodigoInvitacion, textoPremios, type TipoPremio } from "./premio";

export const COOKIE_REFERIDO = "enganche_ref";
export const COOKIE_REFERIDO_MAX_AGE_SEG = 60 * 60 * 24 * 30; // 30 días

// Devuelve el código de invitación del usuario y lo crea la primera vez.
export async function obtenerOCrearCodigo(usuarioId: string): Promise<string> {
  const actual = await query<{ codigo_invitacion: string | null }>(
    "select codigo_invitacion from usuarios where id = $1",
    [usuarioId]
  );
  const existente = actual.rows[0]?.codigo_invitacion;
  if (existente) return existente;

  // Choque de código: muy improbable (31^7), pero se reintenta.
  for (let intento = 0; intento < 5; intento++) {
    try {
      const r = await query<{ codigo_invitacion: string }>(
        `update usuarios set codigo_invitacion = coalesce(codigo_invitacion, $1)
         where id = $2
         returning codigo_invitacion`,
        [generarCodigoInvitacion(), usuarioId]
      );
      if (r.rows[0]) return r.rows[0].codigo_invitacion;
      throw new Error("Usuario no encontrado.");
    } catch (err) {
      const codigo = err instanceof Error && "code" in err ? (err as { code?: string }).code : undefined;
      if (codigo !== "23505") throw err;
    }
  }
  throw new Error("No se pudo generar el código de invitación.");
}

// Al crear la cuenta: si la persona llegó por un enlace de invitación,
// la anota como referida de quien la invitó. Nunca bloquea el registro.
export async function anotarReferido(invitadoId: string, codigoCrudo: string | null | undefined): Promise<void> {
  const codigo = normalizarCodigoInvitacion(codigoCrudo);
  if (!codigo) return;
  try {
    await query(
      `insert into referidos (invitador_id, invitado_id)
       select u.id, $2 from usuarios u
       where u.codigo_invitacion = $1 and u.id <> $2
       on conflict (invitado_id) do nothing`,
      [codigo, invitadoId]
    );
  } catch (err) {
    console.error("[Enganche] No se pudo anotar el referido:", err);
  }
}

// Al subir la foto de perfil: si el usuario era referido de alguien y aún
// no se había cumplido, se cumple. Quien invitó gana su premio solo si aún
// no tiene uno por referidos: es UNO por usuario, sin importar cuántos
// colegas traiga. Si lo gana, le deja un aviso en la app.
export async function cumplirReferidoSiAplica(invitadoId: string, tipo: TipoPremio = PREMIO_POR_REFERIDO): Promise<void> {
  try {
    const r = await query<{ usuario_id: string }>(
      `with cumplido as (
         update referidos set estado = 'cumplido', cumplido_en = now()
         where invitado_id = $1 and estado = 'pendiente'
           and exists (select 1 from usuarios where id = $1 and foto_url is not null)
         returning id, invitador_id
       )
       insert into creditos_premio (usuario_id, tipo, referido_id)
       select c.invitador_id, $2, c.id from cumplido c
       where not exists (
         select 1 from creditos_premio cp
         where cp.usuario_id = c.invitador_id and cp.referido_id is not null
       )
       on conflict do nothing
       returning usuario_id`,
      [invitadoId, tipo]
    );
    const invitadorId = r.rows[0]?.usuario_id;
    if (invitadorId) {
      const nombre = await query<{ nombre_razon_social: string }>(
        "select nombre_razon_social from usuarios where id = $1",
        [invitadoId]
      );
      const quien = nombre.rows[0]?.nombre_razon_social ?? "Tu invitado";
      await query("insert into avisos_usuario (usuario_id, mensaje) values ($1, $2)", [
        invitadorId,
        `🎁 ${quien} completó su perfil en Enganche con tu enlace. Ganaste ${textoPremios(1, tipo)}. Úsala al marcar una oferta como urgente.`,
      ]);
    }
  } catch (err) {
    console.error("[Enganche] No se pudo cumplir el referido:", err);
  }
}

export type ResumenReferidos = {
  codigo: string;
  invitados: number;
  cumplidos: number;
  pendientes: number;
  creditosDisponibles: number;
  creditosUsados: number;
};

export async function resumenReferidos(usuarioId: string): Promise<ResumenReferidos> {
  const codigo = await obtenerOCrearCodigo(usuarioId);
  const [refs, creditos] = await Promise.all([
    query<{ estado: string; total: string }>(
      "select estado::text, count(*) as total from referidos where invitador_id = $1 group by estado",
      [usuarioId]
    ),
    query<{ estado: string; total: string }>(
      "select estado::text, count(*) as total from creditos_premio where usuario_id = $1 group by estado",
      [usuarioId]
    ),
  ]);
  const contar = (filas: { estado: string; total: string }[], estado: string) =>
    Number(filas.find((f) => f.estado === estado)?.total ?? 0);
  const cumplidos = contar(refs.rows, "cumplido");
  const pendientes = contar(refs.rows, "pendiente");
  return {
    codigo,
    invitados: cumplidos + pendientes,
    cumplidos,
    pendientes,
    creditosDisponibles: contar(creditos.rows, "disponible"),
    creditosUsados: contar(creditos.rows, "usado"),
  };
}

export async function contarCreditosDisponibles(usuarioId: string, tipo: TipoPremio): Promise<number> {
  const r = await query<{ total: string }>(
    "select count(*) as total from creditos_premio where usuario_id = $1 and tipo = $2 and estado = 'disponible'",
    [usuarioId, tipo]
  );
  return Number(r.rows[0]?.total ?? 0);
}

// Marca la oferta como urgente gastando un crédito de premio, sin pago.
// Devuelve el id del impulso creado, o un motivo si no se pudo.
export async function marcarUrgenteConCredito(
  publicacionId: string,
  usuarioId: string
): Promise<{ ok: true; impulsoId: string } | { ok: false; motivo: "sin_credito" | "ya_urgente" }> {
  return conTransaccion(async (q) => {
    const credito = await q<{ id: string }>(
      `select id from creditos_premio
       where usuario_id = $1 and tipo = 'urgente' and estado = 'disponible'
       order by creado_en
       limit 1
       for update skip locked`,
      [usuarioId]
    );
    const creditoId = credito.rows[0]?.id;
    if (!creditoId) return { ok: false as const, motivo: "sin_credito" as const };

    const impulso = await q<{ id: string }>(
      `insert into impulsos_urgentes (publicacion_id, solicitado_por_id, valor, credito_id)
       values ($1, $2, 0, $3)
       on conflict (publicacion_id) do nothing
       returning id`,
      [publicacionId, usuarioId, creditoId]
    );
    const impulsoId = impulso.rows[0]?.id;
    if (!impulsoId) return { ok: false as const, motivo: "ya_urgente" as const };

    await q(
      "update creditos_premio set estado = 'usado', usado_en = now(), publicacion_id = $1 where id = $2",
      [publicacionId, creditoId]
    );
    return { ok: true as const, impulsoId };
  });
}
