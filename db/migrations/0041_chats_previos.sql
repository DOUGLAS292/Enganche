-- Chat privado entre el autor y un postulante ANTES de elegir. Solo el autor
-- puede abrirlo (botón "Hablar"); el postulante solo responde. El hilo se
-- identifica igual que el chat de siempre: (publicacion_id, mensajes.ganador_id
-- = el postulante), así que al elegirlo la conversación continúa sin cambios.
create table chats_previos (
  publicacion_id uuid not null references publicaciones (id) on delete cascade,
  postulante_id uuid not null references usuarios (id),
  creado_en timestamptz not null default now(),
  autor_leido_hasta timestamptz,
  postulante_leido_hasta timestamptz,
  primary key (publicacion_id, postulante_id)
);

create index chats_previos_postulante_idx on chats_previos (postulante_id);

-- Igual que el resto de las tablas: RLS activa y sin políticas; la app entra
-- por conexión directa de Postgres, la API pública no debe ver esta tabla.
alter table chats_previos enable row level security;
