@AGENTS.md

# Enganche — instrucciones para Claude

Lee primero **[docs/CONTEXTO.md](docs/CONTEXTO.md)**: qué es Enganche, cómo está
armado, qué servicios usa, cómo diagnosticar fallas y qué está pendiente. Cada
sesión de Claude empieza sin recuerdos; lo que no esté escrito aquí, en
`docs/` o en la memoria del proyecto, se pierde.

## Reglas de Douglas (dueño del producto) — obligatorias

1. **Nunca pedir ni pegar claves, llaves o tokens en el chat.** Van directo a
   Vercel (Settings → Environment Variables) o al panel del proveedor. Ni en
   git, ni en PRs, ni en logs.
2. **Nunca instalar ni abrir la app de WhatsApp en el número de la API** de
   WhatsApp de Enganche (está en la memoria privada del proyecto). Si se
   instala, Meta lo desconecta de la API.
3. **Esperar su "hazlo"** antes de fusionar o publicar cualquier cambio que
   abra el ingreso (login/registro), cambie quién puede entrar, o cobre dinero
   (Wompi, precios, comisión, Urgente). PRs siempre en borrador hasta entonces.
4. **Español sencillo, paso a paso.** Douglas es ingeniero mecánico y CEO, no
   programador: explicar por partes, una acción a la vez, con capturas cuando
   haya que tocar Meta o Vercel (Claude no puede usar su computador).
5. **Recordatorios sin que los pida**: si algo queda pendiente de él (pagos,
   aprobaciones de Meta, revisar un panel), crear el recordatorio.
6. **Enganche no se liga públicamente a otra empresa** en piezas de marketing,
   redes ni textos de la app (salvo lo legal: términos y privacidad). Todo
   trámite sale del correo oficial de Enganche.
7. Terminar las tareas y reportar el resultado sin esperar a que pregunte.
8. **Este repositorio es PÚBLICO.** Aquí no van secretos, datos personales,
   números de celular, la empresa operadora, cifras del negocio ni
   identificadores internos de cuentas: eso vive en la memoria privada del
   proyecto de Claude.

## Cómo trabajar en este repo

- Rama por tarea, PR en borrador, descripción en español sencillo.
- Verificar antes de cada push: `npm run lint`, `npm run typecheck`,
  `npm test` y `npm run build` (son los mismos pasos del CI de GitHub Actions;
  nada se fusiona con la luz roja).
- **Migraciones**: archivo nuevo en `db/migrations/NNNN_nombre.sql` **y**
  aplicarlo en Supabase con la herramienta `apply_migration` (proyecto
  "Enganche"). En producción no existe la tabla `_migrations`, así
  que `npm run migrate` contra producción intentaría reaplicar todo: no usarlo
  ahí.
- Producción solo se despliega desde `main` (Vercel). Las vistas previas no
  tienen la clave de otp.com: **el ingreso solo se prueba en
  https://enganchecolombia.com/entrar**.
- Al aprender algo durable (una decisión, una falla y su causa), escribirlo en
  `docs/CONTEXTO.md` o `docs/OPERACION.md` en el mismo PR.

## Marca

**Luci es la modelo oficial de Enganche**: toda pieza de publicidad con una
persona usa a Luci. Identidad de marca (descripción de Luci, colores,
tipografías y mensajes ya usados) en `marketing/marca/IDENTIDAD.md`.
