-- Notas adicionales de la oferta: texto libre y OPCIONAL con el que quien
-- publica amplía la información (material ya cortado, producción en planta,
-- andamio, forma de pago...). Columna nullable: las ofertas existentes
-- quedan en null y siguen funcionando igual. El límite de 1.000 caracteres
-- también lo impone la base de datos, aunque alguien salte la validación
-- de la app. La app además rechaza teléfonos, correos y enlaces.
alter table publicaciones
  add column if not exists notas_adicionales text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'publicaciones_notas_adicionales_largo'
  ) then
    alter table publicaciones
      add constraint publicaciones_notas_adicionales_largo
      check (notas_adicionales is null or char_length(notas_adicionales) between 1 and 1000);
  end if;
end $$;
