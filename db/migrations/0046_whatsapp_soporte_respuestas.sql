-- Respuestas que el asistente virtual de soporte (IA) envía por WhatsApp.
-- Junto con whatsapp_entrantes forman el historial de cada conversación,
-- para que el asistente recuerde lo que ya se habló. Ver
-- lib/whatsapp/soporte/responder.ts. Solo el backend lee y escribe.
create table if not exists whatsapp_soporte_respuestas (
  id uuid primary key default gen_random_uuid(),
  celular text not null,
  texto text not null,
  wamid text,
  pasar_a_humano boolean not null default false,
  motivo text,
  en_respuesta_a text,
  creado_en timestamptz not null default now()
);

create index if not exists whatsapp_soporte_respuestas_celular_idx on whatsapp_soporte_respuestas (celular, creado_en desc);

alter table whatsapp_soporte_respuestas enable row level security;
