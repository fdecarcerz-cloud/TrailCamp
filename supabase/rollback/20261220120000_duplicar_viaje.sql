-- Deshace migrations/20261220120000_duplicar_viaje.sql.
-- Los viajes ya duplicados quedan como viajes normales; solo se quita la función.
drop function if exists public.duplicar_viaje(bigint, text, text, text, text, text, double precision, double precision, text, bigint[]);
