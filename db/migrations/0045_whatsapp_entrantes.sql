-- Mensajes que la gente le escribe al número de WhatsApp de Enganche
-- (línea de soporte). Los guarda el webhook /api/webhooks/whatsapp.
-- Solo se lee y escribe desde nuestro backend: RLS activo y sin políticas.
create table if not exists whatsapp_entrantes (
  id uuid primary key default gen_random_uuid(),
  wamid text not null unique,
  celular text not null,
  nombre text,
  tipo text not null,
  texto text,
  recibido_en timestamptz not null,
  atendido boolean not null default false,
  creado_en timestamptz not null default now()
);

create index if not exists whatsapp_entrantes_pendientes_idx on whatsapp_entrantes (atendido, recibido_en desc);
create index if not exists whatsapp_entrantes_celular_idx on whatsapp_entrantes (celular, recibido_en desc);

alter table whatsapp_entrantes enable row level security;
