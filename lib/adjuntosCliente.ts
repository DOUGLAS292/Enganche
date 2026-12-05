// Lado del navegador: validar, limpiar y subir adjuntos de una oferta.
// (No importa nada del servidor: este archivo corre en el celular.)

export const ACCEPT_ADJUNTOS = "application/pdf,image/jpeg,image/png,image/webp";
export const TAMANO_MAXIMO_ADJUNTO = 10 * 1024 * 1024;
export const MAXIMO_ADJUNTOS = 5;
const TIPOS = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
// Lado más largo de una foto después de reducirla: de sobra para leer
// medidas en una foto de obra, y pesa una fracción del original.
const LADO_MAXIMO_FOTO = 2560;

export function validarAdjunto(archivo: File): string | null {
  if (!TIPOS.includes(archivo.type)) return `"${archivo.name}": solo se aceptan PDF, JPG, PNG o WEBP.`;
  // Una foto grande se reduce antes de subir, así que se acepta más pesada
  // (hasta 30 MB) y se revisa otra vez después de reducirla.
  const limite = archivo.type === "application/pdf" ? TAMANO_MAXIMO_ADJUNTO : 3 * TAMANO_MAXIMO_ADJUNTO;
  if (archivo.size > limite) return `"${archivo.name}" pesa más de ${archivo.type === "application/pdf" ? 10 : 30} MB.`;
  return null;
}

export function formatoTamano(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

// Las fotos del celular traen escondida la ubicación GPS donde se tomaron
// (datos EXIF), que puede revelar la dirección de la obra o del cliente.
// Redibujar la foto en un canvas genera una imagen nueva SIN esos datos, y
// de paso la reduce para que suba rápido con datos móviles.
async function limpiarFoto(archivo: File): Promise<Blob> {
  const bitmap = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  const escala = Math.min(1, LADO_MAXIMO_FOTO / Math.max(bitmap.width, bitmap.height));
  const ancho = Math.round(bitmap.width * escala);
  const alto = Math.round(bitmap.height * escala);
  const canvas = document.createElement("canvas");
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("sin canvas");
  ctx.drawImage(bitmap, 0, 0, ancho, alto);
  bitmap.close();
  const tipo = archivo.type === "image/jpeg" ? "image/jpeg" : archivo.type;
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, tipo, 0.85));
  if (!blob || blob.type !== tipo) throw new Error("no se pudo recodificar");
  return blob;
}

async function prepararContenido(archivo: File): Promise<Blob> {
  if (archivo.type === "application/pdf") return archivo;
  try {
    return await limpiarFoto(archivo);
  } catch {
    // Navegador muy viejo o imagen rara: se sube tal cual antes que bloquear
    // al usuario. Es la excepción, no la regla.
    return archivo;
  }
}

// Sube un archivo a una oferta ya creada. Devuelve null si salió bien o el
// mensaje de error para mostrarle al usuario.
export async function subirAdjunto(publicacionId: string, archivo: File): Promise<string | null> {
  const invalido = validarAdjunto(archivo);
  if (invalido) return invalido;

  try {
    const contenido = await prepararContenido(archivo);
    if (contenido.size > TAMANO_MAXIMO_ADJUNTO) return `"${archivo.name}" pesa más de 10 MB.`;

    const reserva = await fetch(`/api/publicaciones/${publicacionId}/adjuntos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo: archivo.type, tamano: contenido.size, nombre: archivo.name }),
    });
    const datos = await reserva.json().catch(() => null);
    if (!datos?.ok) return datos?.error ?? `No se pudo subir "${archivo.name}".`;

    const subida = await fetch(datos.urlSubida, {
      method: "PUT",
      headers: { "Content-Type": archivo.type },
      body: contenido,
    });
    if (!subida.ok) return `No se pudo subir "${archivo.name}". Revisa tu conexión e intenta de nuevo.`;

    const confirmacion = await fetch(`/api/publicaciones/${publicacionId}/adjuntos/${datos.adjuntoId}/confirmar`, {
      method: "POST",
    });
    const conf = await confirmacion.json().catch(() => null);
    if (!conf?.ok) return conf?.error ?? `No se pudo subir "${archivo.name}".`;
    return null;
  } catch {
    return `No se pudo subir "${archivo.name}". Revisa tu conexión e intenta de nuevo.`;
  }
}
