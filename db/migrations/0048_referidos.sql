-- Referidos: cada usuario tiene un enlace propio de invitación
-- (enganchecolombia.com/i/CODIGO). Quien se registra entrando por ese
-- enlace queda anotado como referido de quien lo invitó. Cuando el invitado
-- completa su perfil con foto, el referido se cumple y quien invitó gana un
-- premio: un crédito para una publicación gratis (hoy "urgente"; el tipo
-- "destacada" queda previsto para cuando exista ese producto).
-- Solo el backend lee y escribe (RLS sin políticas).
alter table usuarios add column if not exists codigo_invitacion text unique;

create type estado_referido_enum as enum ('pendiente', 'cumplido');

create table if not exists referidos (
  id uuid primary key default gen_random_uuid(),
  invitador_id uuid not null references usuarios (id),
  invitado_id uuid not null unique references usuarios (id),
  estado estado_referido_enum not null default 'pendiente',
  creado_en timestamptz not null default now(),
  cumplido_en timestamptz,
  check (invitador_id <> invitado_id)
);
create index if not exists referidos_invitador_idx on referidos (invitador_id);

create type tipo_premio_enum as enum ('urgente', 'destacada');
create type estado_credito_enum as enum ('disponible', 'usado');

create table if not exists creditos_premio (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios (id),
  tipo tipo_premio_enum not null,
  -- Un referido cumplido da un solo premio, así se toque dos veces.
  referido_id uuid unique references referidos (id),
  estado estado_credito_enum not null default 'disponible',
  publicacion_id uuid references publicaciones (id),
  creado_en timestamptz not null default now(),
  usado_en timestamptz
);
create index if not exists creditos_premio_disponibles_idx
  on creditos_premio (usuario_id, tipo) where estado = 'disponible';

-- Un urgente pagado con crédito queda en 0 pesos y apunta al crédito usado.
alter table impulsos_urgentes add column if not exists credito_id uuid references creditos_premio (id);

alter table referidos enable row level security;
alter table creditos_premio enable row level security;
