-- Integración de ventas (POST /api/integraciones/ventas): cada oferta que
-- llega por la integración guarda la referencia de la venta que la originó.
-- El índice único evita publicar dos veces la misma venta (mismo autor,
-- mismo tipo de trabajo, misma referencia), aunque el sistema que llama
-- repita el envío. Las ofertas publicadas desde la pantalla quedan en null.

alter table publicaciones add column if not exists referencia_externa text;

alter table publicaciones drop constraint if exists publicaciones_referencia_externa_largo;
alter table publicaciones add constraint publicaciones_referencia_externa_largo
  check (referencia_externa is null or char_length(referencia_externa) between 1 and 100);

create unique index if not exists publicaciones_referencia_externa_unica
  on publicaciones (autor_id, tipo_trabajo, referencia_externa)
  where referencia_externa is not null;
