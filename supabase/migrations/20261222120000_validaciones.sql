-- Bloque 2, etapa 7: validaciones en la base.
-- 1. Monto de un gasto: de $1 a $1.000.000. Un pago (is_settlement) puede llegar a $100.000.000,
--    porque una deuda acumulada puede superar el tope de un gasto.
-- 2. Cantidad de material: de 1 a 999.
-- 3. Hora de salida de un auto: "HH:MM" (o vacía). Se revisa solo cuando la hora se escribe o
--    cambia, así los autos antiguos con texto libre ("7:30 am") siguen funcionando.
-- Los datos actuales cumplen las tres reglas (revisado antes de aplicar).

alter table public.expenses add constraint expenses_monto_valido check (
  amount is not null
  and amount >= 1
  and amount <= case when is_settlement then 100000000 else 1000000 end
);

alter table public.gear add constraint gear_cantidad_valida check (quantity between 1 and 999);

create or replace function public.hora_salida_valida()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if btrim(coalesce(new.departure_time, '')) <> ''
     and (tg_op = 'INSERT' or new.departure_time is distinct from old.departure_time)
     and new.departure_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'La hora de salida debe ir como HH:MM, por ejemplo 07:30.';
  end if;
  return new;
end;
$$;

revoke execute on function public.hora_salida_valida() from public, anon, authenticated;

create trigger hora_salida_valida
  before insert or update of departure_time on public.carpools
  for each row execute function public.hora_salida_valida();
