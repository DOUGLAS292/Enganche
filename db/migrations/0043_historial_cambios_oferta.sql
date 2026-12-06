-- Historial de cambios de una oferta editada por su autor. Cada edición
-- guarda UNA fila con lo que cambió ({"campo": {"antes": ..., "despues": ...}}),
-- para que nadie quede atrapado por un cambio de última hora (valor, m² o
-- fechas) sin poder verlo. Solo se escribe desde nuestro backend.
create table if not exists publicacion_cambios (
  id uuid primary key default gen_random_uuid(),
  publicacion_id uuid not null references publicaciones (id) on delete cascade,
  autor_id uuid not null references usuarios (id) on delete cascade,
  cambios jsonb not null,
  creado_en timestamptz not null default now()
);

create index if not exists publicacion_cambios_publicacion_idx
  on publicacion_cambios (publicacion_id, creado_en desc);

-- Igual que el resto de tablas: sin acceso por la API pública de Supabase.
alter table publicacion_cambios enable row level security;
