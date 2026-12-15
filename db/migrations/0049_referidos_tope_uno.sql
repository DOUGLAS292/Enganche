-- Decisión de Douglas (15-dic-2026): el premio por referidos es UNO solo por
-- usuario, sin importar cuántos colegas se registren con su enlace. El
-- índice lo garantiza en la base de datos: un usuario no puede tener más de
-- un crédito que venga de referidos.
create unique index if not exists creditos_premio_un_premio_por_referidos
  on creditos_premio (usuario_id) where referido_id is not null;
