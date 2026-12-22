-- Ajustes de seguridad (22/12/2026). Pendiente de aplicar en Supabase después de revisar.
--
-- 1) El aviso de "semana abierta" solo lo corre la tarea automática (pg_cron, como postgres).
--    Nadie de afuera tiene que poder dispararlo por la API.
revoke execute on function public.kf_week_open_notices() from public, anon, authenticated;

-- 2) La función que calcula el precio del plan no tenía fijado dónde buscar (search_path).
alter function public.kf_plan_price(text, text, numeric, numeric) set search_path to 'public';
