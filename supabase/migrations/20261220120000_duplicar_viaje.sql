-- Bloque 2, etapa 4: duplicar un viaje.
-- Aplicar ANTES de publicar la app nueva. La app anterior sigue funcionando igual.
-- No cambia ningún dato: solo agrega la función duplicar_viaje.

-- Crea un viaje nuevo a partir de otro, todo junto (o todo o nada):
--  * Quien duplica queda como creador (Organizador) con el mismo nombre que tenía en el original.
--  * Del equipo se copian las personas marcadas (p_personas), con su rol, correo y celular.
--    Todas parten en "Voy", sin cuenta unida y con un link de invitación nuevo (los pone la base).
--  * El material se copia sin empacar; queda asignado solo si esa persona también se copió.
--  * No se copian gastos, pagos, autos, boletas, notas ni la asistencia.
-- Es "invoker": la crean las mismas reglas que crear un viaje (RLS y triggers de participants).
create or replace function public.duplicar_viaje(
  p_origen bigint,
  p_tipo text,
  p_nombre text,
  p_destino text,
  p_inicio text,
  p_fin text,
  p_lat double precision,
  p_lon double precision,
  p_lugar text,
  p_personas bigint[]
)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower((select auth.jwt()) ->> 'email');
  v_viaje bigint;
  v_yo text;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para duplicar un viaje.';
  end if;
  if p_origen is null or not public.puede_ver_viaje(p_origen) then
    raise exception 'No se encontró el viaje que quieres duplicar.';
  end if;

  -- El viaje nuevo y la tarjeta del creador, con las mismas revisiones que "Nuevo viaje"
  v_viaje := public.crear_viaje(
    p_tipo, p_nombre, p_destino, p_inicio, p_fin, p_lat, p_lon, p_lugar,
    public.mi_nombre_en_viaje(p_origen)
  );
  select name into v_yo from public.participants where trip_id = v_viaje;

  -- El equipo marcado, en el mismo orden. Se salta la tarjeta propia (ya está como creador)
  -- y a quien tenga el mismo nombre que el creador (el nombre no puede repetirse)
  insert into public.participants (trip_id, name, email, phone, role, status)
  select v_viaje, p.name, p.email, p.phone, p.role, 'Confirmado'
  from public.participants p
  where p.trip_id = p_origen
    and p.id = any(coalesce(p_personas, '{}'))
    and not coalesce(p.user_id = v_uid, false)
    and not coalesce(lower(p.email) = v_email, false)
    and lower(btrim(p.name)) <> lower(btrim(v_yo))
  order by p.created_at, p.id;

  -- El material (solo en un viaje: un grupo de gastos no lo muestra)
  if coalesce(p_tipo, 'viaje') = 'viaje' then
    insert into public.gear (trip_id, name, quantity, priority, status, assigned_to)
    select
      v_viaje,
      coalesce(nullif(btrim(g.name), ''), btrim(g.item)),
      g.quantity,
      g.priority,
      'Pendiente',
      (select n.name from public.participants n where n.trip_id = v_viaje and n.name = g.assigned_to)
    from public.gear g
    where g.trip_id = p_origen
      and coalesce(nullif(btrim(g.name), ''), nullif(btrim(g.item), '')) is not null
    order by g.created_at, g.id;
  end if;

  return v_viaje;
end;
$$;

revoke execute on function public.duplicar_viaje(bigint, text, text, text, text, text, double precision, double precision, text, bigint[]) from public, anon;
grant execute on function public.duplicar_viaje(bigint, text, text, text, text, text, double precision, double precision, text, bigint[]) to authenticated;
