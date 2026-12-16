-- Guarda (o reasigna) la suscripción push de ESTE móvil a la persona que tiene la sesión abierta.
-- Antes se hacía con un upsert directo a push_subscriptions, que fallaba si el móvil había estado
-- suscrito con otra cuenta (la fila era de otro usuario y RLS no dejaba actualizarla), y la app
-- seguía mostrando "Activadas" aunque el servidor no tuviera la suscripción.
create or replace function public.kf_save_push(t uuid, p_endpoint text, p_p256dh text, p_auth text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_app text := public.kf_app_user(t);
begin
  if auth.uid() is null or v_app is null then raise exception 'KF_FORBIDDEN'; end if;
  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'KF_BAD_SUBSCRIPTION';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, tenant_id, app_user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), t, v_app, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, tenant_id = excluded.tenant_id, app_user_id = excluded.app_user_id,
        p256dh = excluded.p256dh, auth = excluded.auth;
end $function$;

revoke all on function public.kf_save_push(uuid, text, text, text) from public, anon;
grant execute on function public.kf_save_push(uuid, text, text, text) to authenticated;
