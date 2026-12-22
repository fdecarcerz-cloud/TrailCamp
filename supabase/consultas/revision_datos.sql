-- Solo lectura. Busca datos que impedirían pasar de nombres a identificadores (bloque 3, etapa 2):
--   1. nombres en material, autos, gastos o pagos que no coinciden exacto con nadie del equipo
--      (se sugiere la tarjeta parecida, sin distinguir mayúsculas ni espacios, si hay una sola);
--   2. divisiones de gastos incompletas o raras;
--   3. autos que no cumplen las reglas (una persona en dos autos, conductor de pasajero, sobrecupo).
-- Incluye lo que está en la papelera, porque se puede restaurar. Una fila por problema.
with equipo as (
  select trip_id, id, name, lower(btrim(name)) as clave from public.participants
),
nombres as (
  select 'material' as tabla, g.id, g.trip_id, 'lleva' as rol, g.assigned_to as nombre, null::timestamptz as papelera
  from public.gear g where g.assigned_to is not null
  union all
  select 'autos', c.id, c.trip_id, 'conductor', c.driver_name, null from public.carpools c
  union all
  select 'autos', c.id, c.trip_id, 'pasajero', p, null from public.carpools c, unnest(coalesce(c.passengers, '{}')) p
  union all
  select case when e.is_settlement then 'pagos' else 'gastos' end, e.id, e.trip_id, 'pagó', e.paid_by, e.deleted_at
  from public.expenses e
  union all
  select case when e.is_settlement then 'pagos' else 'gastos' end, e.id, e.trip_id,
    case when e.is_settlement then 'recibió' else 'participa' end, p, e.deleted_at
  from public.expenses e, unnest(coalesce(e.split_between, '{}')) p
),
sueltos as (
  select n.*,
    (select string_agg(q.name || ' (tarjeta ' || q.id || ')', ', ') from equipo q
     where q.trip_id = n.trip_id and q.clave = lower(btrim(coalesce(n.nombre, '')))) as parecido
  from nombres n
  where not exists (select 1 from equipo q where q.trip_id = n.trip_id and q.name = n.nombre)
),
problemas as (
  -- 1. Nombres que no calzan
  select s.tabla, s.id, s.trip_id, s.papelera,
    case when s.nombre is null or btrim(s.nombre) = '' then 'sin nombre de quien ' || s.rol
         else 'nombre que no está en el equipo (' || s.rol || ')' end as problema,
    coalesce('"' || s.nombre || '"', '(vacío)') || coalesce(' → parecido a ' || s.parecido, ' → sin parecido') as detalle
  from sueltos s

  -- 2. Divisiones de gastos y pagos
  union all
  select case when e.is_settlement then 'pagos' else 'gastos' end, e.id, e.trip_id, e.deleted_at, x.problema, x.detalle
  from public.expenses e
  cross join lateral (
    select 'nadie entre quienes dividir' as problema, null::text as detalle
    where cardinality(coalesce(e.split_between, '{}')) = 0
    union all
    select 'una persona repetida en la división', string_agg(r.p, ', ')
    from (select p from unnest(e.split_between) p group by p having count(*) > 1) r
    having count(*) > 0
    union all
    select 'modo "' || e.split_mode || '" sin valores (se divide en partes iguales)', null
    where e.split_mode in ('partes', 'montos') and e.split_values is null
    union all
    select 'valores que no calzan con las personas', cardinality(e.split_values) || ' valores, ' || cardinality(e.split_between) || ' personas'
    where e.split_values is not null and cardinality(e.split_values) <> cardinality(coalesce(e.split_between, '{}'))
    union all
    select 'por partes, todas en cero', null
    where e.split_mode = 'partes' and e.split_values is not null
      and coalesce((select sum(greatest(0, coalesce(v, 0))) from unnest(e.split_values) v), 0) = 0
    union all
    select 'montos exactos que no suman el total', 'suman ' || (select coalesce(sum(coalesce(v, 0)), 0) from unnest(e.split_values) v) || ' de ' || e.amount
    where e.split_mode = 'montos' and e.split_values is not null
      and (select coalesce(sum(coalesce(v, 0)), 0) from unnest(e.split_values) v) <> e.amount
    union all
    select 'valor vacío o negativo en la división', array_to_string(e.split_values, ', ', '(vacío)')
    where e.split_values is not null and exists (select 1 from unnest(e.split_values) v where v is null or v < 0)
    union all
    select 'pago con ' || cardinality(coalesce(e.split_between, '{}')) || ' personas que reciben', array_to_string(e.split_between, ', ')
    where e.is_settlement and cardinality(coalesce(e.split_between, '{}')) <> 1
    union all
    select 'pago a sí mismo', e.paid_by
    where e.is_settlement and e.split_between = array[e.paid_by]
    union all
    select 'monto vacío o en cero', null where coalesce(e.amount, 0) <= 0
  ) x

  -- 3. Reglas de los autos
  union all
  select 'autos', r.id, r.trip_id, null, 'una persona repetida en los pasajeros', string_agg(r.p, ', ')
  from (select c.id, c.trip_id, p from public.carpools c, unnest(c.passengers) p group by c.id, c.trip_id, p having count(*) > 1) r
  group by r.id, r.trip_id
  union all
  select 'autos', c.id, c.trip_id, null, 'más pasajeros que asientos', cardinality(c.passengers) || ' pasajeros, ' || c.seats_available || ' asientos'
  from public.carpools c where cardinality(coalesce(c.passengers, '{}')) > c.seats_available
  union all
  select 'autos', c.id, c.trip_id, null, 'el conductor también va de pasajero', c.driver_name
  from public.carpools c where c.driver_name = any(coalesce(c.passengers, '{}'))
  union all
  select 'autos', min(x.id), x.trip_id, null, 'una persona en más de un auto', x.nombre || ' (autos ' || string_agg(distinct x.id::text, ', ') || ')'
  from (
    select c.id, c.trip_id, c.driver_name as nombre from public.carpools c
    union all
    select c.id, c.trip_id, p from public.carpools c, unnest(coalesce(c.passengers, '{}')) p
  ) x
  group by x.trip_id, x.nombre having count(distinct x.id) > 1
)
select pr.tabla, pr.id, pr.trip_id as viaje, t.name as nombre_viaje,
  case when pr.papelera is null then 'no' else 'sí' end as en_papelera,
  pr.problema, pr.detalle
from problemas pr join public.trips t on t.id = pr.trip_id
order by pr.trip_id, pr.tabla, pr.id, pr.problema;
