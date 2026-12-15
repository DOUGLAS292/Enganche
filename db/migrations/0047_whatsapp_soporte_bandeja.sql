-- Bandeja de soporte del admin (/admin/soporte): las respuestas pueden ser
-- del asistente (ia) o de una persona del equipo (humano), y se guarda hasta
-- cuándo leyó el admin cada conversación para marcar las que tienen mensajes
-- sin leer. Solo el backend lee y escribe (RLS sin políticas).
alter table whatsapp_soporte_respuestas
  add column if not exists origen text not null default 'ia' check (origen in ('ia', 'humano'));
alter table whatsapp_soporte_respuestas
  add column if not exists admin_id uuid;

create table if not exists whatsapp_soporte_lecturas (
  celular text primary key,
  leido_hasta timestamptz not null default now()
);

alter table whatsapp_soporte_lecturas enable row level security;
