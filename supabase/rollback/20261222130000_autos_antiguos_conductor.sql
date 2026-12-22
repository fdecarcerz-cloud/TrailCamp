-- Deshace supabase/migrations/20261222130000_autos_antiguos_conductor.sql: deja los dos autos
-- como estaban (conductor escrito a mano; en el auto 3, la tarjeta 7 vuelve a ir de pasajera).
update public.carpools c
set driver_name = 'fernando'
from public.participants p
where c.id = 1 and p.id = 2 and c.driver_name = p.name;

update public.carpools c
set driver_name = 'Trooper',
    car = null,
    passengers = array_prepend(p.name, c.passengers)
from public.participants p
where c.id = 3 and p.id = 7 and c.driver_name = p.name;
