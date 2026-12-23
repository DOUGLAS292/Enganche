-- Referidos: hasta ahora el código de invitación se creaba solo cuando la
-- persona abría la pantalla "Invita y gana", así que casi nadie tenía enlace
-- para compartir. Esta migración le da su código a todos los usuarios que aún
-- no lo tienen (mismo alfabeto que lib/referidos/premio.ts: sin 0/O ni
-- 1/I/L, 7 caracteres). Si un código sale repetido (muy improbable), se
-- vuelve a sortear. Las cuentas nuevas ya salen con código desde el registro.
do $$
declare
  alfabeto constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  u record;
  nuevo text;
begin
  for u in select id from usuarios where codigo_invitacion is null loop
    loop
      select string_agg(substr(alfabeto, 1 + floor(random() * length(alfabeto))::int, 1), '')
        into nuevo
        from generate_series(1, 7);
      begin
        update usuarios set codigo_invitacion = nuevo
          where id = u.id and codigo_invitacion is null;
        exit;
      exception when unique_violation then
        -- código repetido: se sortea otro
      end;
    end loop;
  end loop;
end $$;
