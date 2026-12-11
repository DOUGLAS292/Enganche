// Regla de producto (Douglas, 11-dic-2026): al cerrar un trabajo y al
// calificarlo, la otra parte SIEMPRE recibe aviso, sin importar la comisión
// (también con comisión $0). Aplica a todos los usuarios.
export function textoAvisoCalificacion(estrellas: number, sistema: string, yaCalificoDeVuelta: boolean) {
  return {
    titulo: `Te calificaron con ${estrellas} ${estrellas === 1 ? "estrella" : "estrellas"}`,
    cuerpo: yaCalificoDeVuelta
      ? `Recibiste una calificación por "${sistema}".`
      : `Recibiste una calificación por "${sistema}". Entra y califica tú también.`,
  };
}

/** Al cerrar: con comisión > 0 ya sale el aviso de comisión; con $0 sale este. */
export function debeAvisarCierreSinComision(comisionNueva: boolean, valorComision: number): boolean {
  return comisionNueva && valorComision === 0;
}
