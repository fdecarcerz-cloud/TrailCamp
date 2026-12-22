-- Deshace supabase/migrations/20261222120000_validaciones.sql. No toca datos.

alter table public.expenses drop constraint if exists expenses_monto_valido;
alter table public.gear drop constraint if exists gear_cantidad_valida;
drop trigger if exists hora_salida_valida on public.carpools;
drop function if exists public.hora_salida_valida();
