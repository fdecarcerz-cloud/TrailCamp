-- Bloque 3, etapa 2: dos autos antiguos tenían un conductor escrito a mano que no calzaba con
-- nadie del equipo. El usuario decidió cómo arreglarlos (2026-12-22):
--   auto 1 (viaje 2): maneja la tarjeta 2 (la misma persona, escrita distinto);
--   auto 3 (viaje 7): maneja la tarjeta 7, que iba de pasajera; "Trooper" (el auto, escrito como
--                     conductor) pasa a ser la etiqueta del auto.
-- Se usan los identificadores de las tarjetas para no escribir nombres aquí. Si los autos ya
-- cambiaron, no hace nada y avisa.
do $$
begin
  update public.carpools c
  set driver_name = p.name
  from public.participants p
  where c.id = 1 and c.driver_name = 'fernando' and p.id = 2 and p.trip_id = c.trip_id;
  if not found then
    raise exception 'El auto 1 ya no está como antes: revisa antes de aplicar.';
  end if;

  update public.carpools c
  set driver_name = p.name,
      car = coalesce(c.car, 'Trooper'),
      passengers = array_remove(c.passengers, p.name)
  from public.participants p
  where c.id = 3 and c.driver_name = 'Trooper' and p.id = 7 and p.trip_id = c.trip_id;
  if not found then
    raise exception 'El auto 3 ya no está como antes: revisa antes de aplicar.';
  end if;
end;
$$;
