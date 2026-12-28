// Corre una tarea por cada elemento, pero con máximo `limite` al mismo tiempo.
// Para avisos a muchas personas: un Promise.all sobre toda la lista abre todas
// las consultas y peticiones de golpe, y la fila de la base de datos se agota.
// Nunca lanza error: si una tarea falla, su resultado es null y siguen las demás.
export async function conLimite<T, R>(elementos: T[], limite: number, tarea: (elemento: T) => Promise<R>): Promise<(R | null)[]> {
  const resultados: (R | null)[] = new Array(elementos.length).fill(null);
  let siguiente = 0;
  async function trabajador() {
    while (siguiente < elementos.length) {
      const i = siguiente++;
      try {
        resultados[i] = await tarea(elementos[i]);
      } catch (err) {
        console.error("[Enganche] Falló un envío del grupo:", (err as Error).message);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limite), elementos.length) }, trabajador));
  return resultados;
}
