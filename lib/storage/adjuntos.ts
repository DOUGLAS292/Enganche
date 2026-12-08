import { query } from "@/lib/db";
import { obtenerUsuarioIdDeSesion } from "@/lib/auth/session";

// Adjuntos de ofertas en el bucket PRIVADO "adjuntos-ofertas" de Supabase
// Storage (ver migración 0040). Todas las llamadas a Storage usan la llave
// service_role, que solo existe en el servidor (Vercel). El navegador nunca
// la ve: recibe enlaces firmados que vencen solos.

export const BUCKET_ADJUNTOS = "adjuntos-ofertas";
export const TIPOS_ADJUNTO = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export type TipoAdjunto = (typeof TIPOS_ADJUNTO)[number];
export const TAMANO_MAXIMO_ADJUNTO = 10 * 1024 * 1024; // 10 MB
export const MAXIMO_ADJUNTOS_POR_OFERTA = 5;
// Un enlace de lectura dura lo justo para abrir el archivo o ver la foto.
const SEGUNDOS_ENLACE_LECTURA = 10 * 60;

const EXTENSION: Record<TipoAdjunto, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function esTipoAdjunto(tipo: string): tipo is TipoAdjunto {
  return (TIPOS_ADJUNTO as readonly string[]).includes(tipo);
}

export function extensionPara(tipo: TipoAdjunto): string {
  return EXTENSION[tipo];
}

function credenciales(): { url: string; llave: string } | null {
  // .trim() por si el valor quedó con un espacio o salto de línea al pegarlo
  // en Vercel (rompe el header HTTP con un error poco claro).
  const url = process.env.SUPABASE_URL?.trim();
  // Una llave nunca lleva espacios: se quitan saltos de línea que se cuelan al pegarla en Vercel.
  const llave = process.env.SUPABASE_SERVICE_ROLE_KEY?.replace(/\s+/g, "");
  if (!url || !llave) return null;
  return { url: url.replace(/\/+$/, ""), llave };
}

export function adjuntosConfigurados(): boolean {
  return credenciales() !== null;
}

function headers(llave: string, extra?: Record<string, string>): Record<string, string> {
  return { Authorization: `Bearer ${llave}`, apikey: llave, ...extra };
}

function rutaCodificada(ruta: string): string {
  return ruta.split("/").map(encodeURIComponent).join("/");
}

// Enlace para que el navegador suba el archivo directo a Supabase (sin pasar
// por Vercel, que limita el cuerpo de cada petición a ~4,5 MB). Solo sirve
// para esa ruta exacta y vence en 2 horas.
export async function crearEnlaceSubida(ruta: string): Promise<string | null> {
  const c = credenciales();
  if (!c) return null;
  const res = await fetch(`${c.url}/storage/v1/object/upload/sign/${BUCKET_ADJUNTOS}/${rutaCodificada(ruta)}`, {
    method: "POST",
    headers: headers(c.llave),
  });
  if (!res.ok) {
    console.error(`[Enganche] No se pudo crear el enlace de subida (${res.status}): ${await res.text()}`);
    return null;
  }
  const data = (await res.json()) as { url?: string };
  return data.url ? `${c.url}/storage/v1${data.url}` : null;
}

// Enlace temporal para ver o descargar un adjunto.
export async function crearEnlaceLectura(ruta: string, nombreDescarga?: string): Promise<string | null> {
  const c = credenciales();
  if (!c) return null;
  const res = await fetch(`${c.url}/storage/v1/object/sign/${BUCKET_ADJUNTOS}/${rutaCodificada(ruta)}`, {
    method: "POST",
    headers: headers(c.llave, { "Content-Type": "application/json" }),
    body: JSON.stringify({ expiresIn: SEGUNDOS_ENLACE_LECTURA }),
  });
  if (!res.ok) {
    console.error(`[Enganche] No se pudo crear el enlace de lectura (${res.status}): ${await res.text()}`);
    return null;
  }
  const data = (await res.json()) as { signedURL?: string };
  if (!data.signedURL) return null;
  const enlace = `${c.url}/storage/v1${data.signedURL}`;
  return nombreDescarga ? `${enlace}&download=${encodeURIComponent(nombreDescarga)}` : enlace;
}

// Lee tamaño y tipo reales del archivo ya subido (para no confiar en lo que
// dijo el navegador). Devuelve null si el archivo no existe.
export async function infoArchivo(ruta: string): Promise<{ tamano: number; tipo: string } | null> {
  const c = credenciales();
  if (!c) return null;
  const corte = ruta.lastIndexOf("/");
  const carpeta = ruta.slice(0, corte);
  const nombre = ruta.slice(corte + 1);
  const res = await fetch(`${c.url}/storage/v1/object/list/${BUCKET_ADJUNTOS}`, {
    method: "POST",
    headers: headers(c.llave, { "Content-Type": "application/json" }),
    body: JSON.stringify({ prefix: carpeta, search: nombre, limit: 10, offset: 0 }),
  });
  if (!res.ok) {
    console.error(`[Enganche] No se pudo verificar el adjunto (${res.status}): ${await res.text()}`);
    return null;
  }
  const lista = (await res.json()) as { name: string; metadata?: { size?: number; mimetype?: string } | null }[];
  const archivo = lista.find((o) => o.name === nombre);
  if (!archivo?.metadata?.size) return null;
  return { tamano: Number(archivo.metadata.size), tipo: String(archivo.metadata.mimetype ?? "") };
}

export async function borrarArchivos(rutas: string[]): Promise<void> {
  const c = credenciales();
  if (!c || rutas.length === 0) return;
  const res = await fetch(`${c.url}/storage/v1/object/${BUCKET_ADJUNTOS}`, {
    method: "DELETE",
    headers: headers(c.llave, { "Content-Type": "application/json" }),
    body: JSON.stringify({ prefixes: rutas }),
  });
  if (!res.ok) {
    console.error(`[Enganche] No se pudieron borrar adjuntos (${res.status}): ${await res.text()}`);
  }
}

type OfertaParaAdjuntos = { autor_id: string; ganador_id: string | null; estado: string };

export async function obtenerOferta(publicacionId: string): Promise<OfertaParaAdjuntos | null> {
  if (!/^[0-9a-f-]{36}$/i.test(publicacionId)) return null;
  const r = await query<OfertaParaAdjuntos>(
    "select autor_id, ganador_id, estado from publicaciones where id = $1",
    [publicacionId]
  );
  return r.rows[0] ?? null;
}

// Quién puede VER los adjuntos de una oferta:
// - Mientras la oferta está abierta: cualquier usuario registrado con sesión
//   (igual que el detalle de la oferta; necesitan ver el plano para decidir
//   si se postulan).
// - Cuando ya no está abierta (enganchada, completada, cancelada, expirada):
//   solo el autor, el elegido y los administradores.
export function puedeVerAdjuntos(oferta: OfertaParaAdjuntos, usuarioId: string, esAdmin: boolean): boolean {
  if (oferta.autor_id === usuarioId || oferta.ganador_id === usuarioId || esAdmin) return true;
  return oferta.estado === "abierta";
}

// Solo el autor agrega o quita adjuntos, y solo mientras la oferta sigue viva.
export function puedeEditarAdjuntos(oferta: OfertaParaAdjuntos, usuarioId: string): boolean {
  return oferta.autor_id === usuarioId && (oferta.estado === "abierta" || oferta.estado === "en_proceso");
}

export async function usuarioYAdmin(): Promise<{ usuarioId: string; esAdmin: boolean } | null> {
  const usuarioId = await obtenerUsuarioIdDeSesion();
  if (!usuarioId) return null;
  const r = await query<{ es_admin: boolean }>("select es_admin from usuarios where id = $1", [usuarioId]);
  return { usuarioId, esAdmin: Boolean(r.rows[0]?.es_admin) };
}

export type AdjuntoVisible = {
  id: string;
  tipo: TipoAdjunto;
  tamanoBytes: number;
  // Nombre real solo para el autor; para los demás, uno genérico.
  nombre: string;
};

export async function listarAdjuntos(publicacionId: string, esAutor: boolean): Promise<AdjuntoVisible[]> {
  // Si la migración 0040 aún no se ha aplicado, el detalle de la oferta debe
  // seguir funcionando igual que antes, solo que sin adjuntos.
  const r = await query<{ id: string; tipo: TipoAdjunto; tamano_bytes: number; nombre_original: string }>(
    `select id, tipo, tamano_bytes, nombre_original
     from publicacion_adjuntos
     where publicacion_id = $1 and estado = 'listo'
     order by creado_en asc`,
    [publicacionId]
  ).catch((err) => {
    console.error("[Enganche] No se pudieron listar los adjuntos:", err);
    return { rows: [] as { id: string; tipo: TipoAdjunto; tamano_bytes: number; nombre_original: string }[] };
  });
  let fotos = 0;
  let documentos = 0;
  return r.rows.map((a) => {
    const esPdf = a.tipo === "application/pdf";
    const generico = esPdf ? `Documento ${++documentos} (PDF)` : `Foto ${++fotos}`;
    return { id: a.id, tipo: a.tipo, tamanoBytes: a.tamano_bytes, nombre: esAutor ? a.nombre_original : generico };
  });
}
