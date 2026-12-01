-- Adjuntos de las ofertas (planos, fotos de la obra, medidas en PDF o imagen).
--
-- A diferencia de "avatares", este bucket es PRIVADO: un plano o una foto
-- de obra puede mostrar la dirección o datos del cliente final, así que
-- nadie puede leer un archivo con un enlace permanente. Solo nuestro
-- backend (con la llave service_role, que vive únicamente en Vercel) crea
-- enlaces temporales de subida y de lectura, después de comprobar la sesión
-- y que la persona tenga derecho a ver esa oferta. Por eso NO se crea
-- ninguna política para "anon" ni "authenticated" sobre este bucket.
--
-- El propio bucket rechaza archivos de más de 10 MB o de un tipo distinto
-- a PDF/JPG/PNG/WEBP, aunque alguien salte la validación de la app.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'adjuntos-ofertas',
  'adjuntos-ofertas',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

create table if not exists publicacion_adjuntos (
  id uuid primary key default gen_random_uuid(),
  publicacion_id uuid not null references publicaciones (id) on delete cascade,
  autor_id uuid not null references usuarios (id) on delete cascade,
  -- Ruta dentro del bucket: "<publicacion_id>/<uuid>.<ext>". Nunca lleva
  -- el nombre original del archivo (puede traer el nombre del cliente).
  ruta text not null unique,
  -- Nombre original, solo para que el autor reconozca su archivo. A los
  -- demás usuarios se les muestra un nombre genérico ("Plano 1 · PDF").
  nombre_original text not null,
  tipo text not null check (tipo in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  tamano_bytes integer not null check (tamano_bytes > 0 and tamano_bytes <= 10485760),
  -- 'pendiente' mientras el navegador sube el archivo; 'listo' cuando el
  -- backend comprobó que el archivo realmente quedó en el bucket.
  estado text not null default 'pendiente' check (estado in ('pendiente', 'listo')),
  creado_en timestamptz not null default now()
);

create index if not exists publicacion_adjuntos_publicacion_idx
  on publicacion_adjuntos (publicacion_id, creado_en);

-- Igual que el resto de tablas: sin acceso por la API pública de Supabase,
-- solo desde nuestro backend con DATABASE_URL.
alter table publicacion_adjuntos enable row level security;
