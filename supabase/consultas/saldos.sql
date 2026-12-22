-- Solo lectura. El total gastado de cada viaje y el saldo de cada persona, con la misma cuenta
-- que hace la app (lib/expenses.ts: sharesOf y summarize). Lo de la papelera no cuenta.
-- Sirve para comparar antes y después de un cambio en la base: los resultados deben quedar idénticos.
-- Versión 1: lee las columnas con nombres (paid_by, split_between, split_values).
with gastos as (
  select e.id, e.trip_id, coalesce(e.amount, 0)::numeric as monto, e.paid_by, e.is_settlement,
    e.split_mode, coalesce(e.split_between, '{}') as personas,
    -- Las partes o montos solo valen si hay uno por persona; si no, se divide en partes iguales
    case when e.split_values is not null and cardinality(e.split_values) = cardinality(coalesce(e.split_between, '{}'))
      then e.split_values end as valores
  from public.expenses e
  where e.deleted_at is null
),
por_persona as (
  select g.id, g.trip_id, g.monto, g.is_settlement, g.split_mode, g.valores, p.nombre, p.pos,
    case
      when g.split_mode = 'partes' and g.valores is not null then greatest(0, coalesce(g.valores[p.pos], 0))
      else 1
    end as peso
  from gastos g
  cross join lateral unnest(g.personas) with ordinality as p(nombre, pos)
),
partes as (
  select pp.trip_id, pp.nombre, pp.is_settlement,
    case
      when pp.split_mode = 'montos' and pp.valores is not null then coalesce(pp.valores[pp.pos], 0)
      else pp.monto * pp.peso / coalesce(nullif(sum(pp.peso) over (partition by pp.id), 0), 1)
    end as parte
  from por_persona pp
),
personas as (
  select p.trip_id, p.id as participante, p.name as nombre,
    coalesce((select sum(g.monto) from gastos g where g.trip_id = p.trip_id and g.paid_by = p.name and not g.is_settlement), 0) as pago,
    coalesce((select sum(g.monto) from gastos g where g.trip_id = p.trip_id and g.paid_by = p.name), 0) as pago_con_pagos,
    coalesce((select sum(x.parte) from partes x where x.trip_id = p.trip_id and x.nombre = p.name and not x.is_settlement), 0) as le_toca,
    coalesce((select sum(x.parte) from partes x where x.trip_id = p.trip_id and x.nombre = p.name), 0) as le_toca_con_pagos
  from public.participants p
)
select t.id as viaje, t.name as nombre_viaje,
  (select coalesce(sum(g.monto), 0) from gastos g where g.trip_id = t.id and not g.is_settlement) as total_gastado,
  (select coalesce(json_agg(json_build_object(
      'participante', pe.participante,
      'nombre', pe.nombre,
      'pago', round(pe.pago, 4),
      'le_toca', round(pe.le_toca, 4),
      'saldo', round(pe.pago_con_pagos - pe.le_toca_con_pagos, 4)
    ) order by pe.participante), '[]'::json)
   from personas pe where pe.trip_id = t.id) as personas
from public.trips t
order by t.id;
