// Texto del estado de la comisión que ve quien ejecutó el trabajo.
// Con comisión $0 (mes de bienvenida) no se debe decir "Pendiente de pago".
const ESTADO_COMISION: Record<string, string> = {
  pendiente: "Pendiente de pago",
  marcada_pagada: "Marcada como pagada — a la espera de confirmación",
  confirmada: "Confirmada",
  rechazada: "Rechazada — el pago no fue confirmado, vuelve a marcarla cuando lo resuelvas",
};

export function textoEstadoComision(valorComision: number, estado: string): string {
  if (valorComision === 0) return "Sin comisión: no debes pagar nada por este trabajo.";
  return ESTADO_COMISION[estado] ?? estado;
}
