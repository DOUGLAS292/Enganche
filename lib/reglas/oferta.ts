// Reglas de quién puede hacer qué con una oferta. Las rutas de la API las usan
// y los tests las vigilan: si alguien las cambia por error, el CI falla.

export type OfertaBasica = {
  autor_id: string;
  estado: string;
  ganador_id: string | null;
};

export function esAutor(oferta: Pick<OfertaBasica, "autor_id"> | undefined | null, usuarioId: string): boolean {
  return Boolean(oferta) && oferta!.autor_id === usuarioId;
}

// Editar (notas o todos los campos): solo el autor, oferta abierta y sin elegido.
export function puedeEditarOferta(oferta: OfertaBasica, usuarioId: string): boolean {
  return esAutor(oferta, usuarioId) && oferta.estado === "abierta" && !oferta.ganador_id;
}

// Reabrir: solo el autor y solo si la oferta está en proceso.
export function puedeReabrirOferta(oferta: OfertaBasica, usuarioId: string): boolean {
  return esAutor(oferta, usuarioId) && oferta.estado === "en_proceso";
}
