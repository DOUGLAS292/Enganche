-- Avisos por WhatsApp (plantillas "Utility" de Meta), ver lib/whatsapp/enviar.ts.
--
-- whatsapp_envios: una fila por aviso intentado. La clave única evita enviar
-- dos veces el mismo aviso; las filas de las últimas 24 h sirven para no
-- pasar el límite diario de personas distintas que permite Meta. El cron
-- diario borra las filas de más de 30 días. Solo se escribe desde nuestro
-- backend.
create table if not exists whatsapp_envios (
  id uuid primary key default gen_random_uuid(),
  clave text not null unique,
  aviso text not null,
  plantilla text not null,
  celular text not null,
  estado text not null default 'reservado' check (estado in ('reservado', 'enviado', 'fallido')),
  codigo_error text,
  wamid text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz
);

create index if not exists whatsapp_envios_creado_idx on whatsapp_envios (creado_en);
create index if not exists whatsapp_envios_celular_idx on whatsapp_envios (celular, creado_en);

alter table whatsapp_envios enable row level security;

-- Preferencia de cada persona: si la apaga, no recibe avisos por WhatsApp
-- (el push y los avisos dentro de la app siguen igual).
alter table usuarios add column if not exists whatsapp_avisos boolean not null default true;
