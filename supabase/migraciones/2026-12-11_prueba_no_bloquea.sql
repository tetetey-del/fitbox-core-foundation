-- Cuando termina la prueba gratis el box NO se bloquea solo.
-- Sigue funcionando hasta que la plataforma lo pase a status 'blocked' a mano.
create or replace function public.kf_plan_blocked(t uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce((select status = 'blocked' from public.tenant_plans where tenant_id = t), false)
$function$;
