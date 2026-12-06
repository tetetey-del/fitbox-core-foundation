-- Box nuevo: mail de bienvenida al dueño (kf-email tipo 'welcome') y aviso a todas las cuentas de la
-- plataforma (tete.tey y hola.kinflow; antes solo iba a hola.kinflow). Edge Function kf-email v5.
create or replace function public.kf_platform_alerts_email()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.tenant_id is not null then
    perform public.kf_email('welcome', new.tenant_id::text);
  end if;
  perform public.kf_email('new_box', new.id::text);
  return new;
end $function$;
