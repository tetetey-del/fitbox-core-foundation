-- El día que termina la prueba gratis: mail a la dueña ("Tu prueba gratis terminó", con planes y cómo pagar)
-- y aviso en la app (campanita + notificación al móvil). Una sola vez por prueba.
alter table public.tenant_plans add column if not exists trial_ended_notice_at timestamptz;

create or replace function public.kf_trial_ended_notices()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r record;
  u record;
  v_nid text;
  v_now text := public.kf_now_text();
  v_count int := 0;
begin
  for r in
    select tenant_id from public.tenant_plans
     where status = 'trial' and trial_ended_notice_at is null
       and trial_ends_at <= now() and trial_ends_at > now() - interval '3 days'
  loop
    perform public.kf_email('trial_ended', r.tenant_id::text);
    for u in
      select distinct app_user_id from public.tenant_users
       where tenant_id = r.tenant_id and role = 'admin' and app_user_id is not null
    loop
      v_nid := gen_random_uuid()::text;
      insert into public.records (tenant_id, collection, id, data)
      values (r.tenant_id, 'notifications', v_nid, jsonb_build_object(
        'id', v_nid, 'tenantId', r.tenant_id::text, 'userId', u.app_user_id,
        'type', 'trial_ended',
        'title', 'Tu prueba gratis terminó',
        'body', 'Elige un plan para que tu app no se pause. En Configuración → Tu plan tienes los precios y cómo pagar.',
        'read', false, 'linkTo', '/configuracion#plan', 'createdAt', v_now, 'updatedAt', v_now));
    end loop;
    update public.tenant_plans set trial_ended_notice_at = now() where tenant_id = r.tenant_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $function$;
revoke all on function public.kf_trial_ended_notices() from public, anon, authenticated;

-- Si la plataforma le cambia la fecha de fin de prueba, el aviso de "terminó" se puede volver a mandar.
do $$
declare v_def text := pg_get_functiondef('public.kf_platform_set_plan'::regproc);
begin
  if position('trial_ended_notice_at' in v_def) = 0 then
    if position('trial_notice_sent_at = case when tenant_plans.trial_ends_at is distinct from excluded.trial_ends_at then null else tenant_plans.trial_notice_sent_at end;' in v_def) = 0 then
      raise exception 'kf_platform_set_plan: no se encontró el texto a reemplazar';
    end if;
    execute replace(v_def,
      'trial_notice_sent_at = case when tenant_plans.trial_ends_at is distinct from excluded.trial_ends_at then null else tenant_plans.trial_notice_sent_at end;',
      'trial_notice_sent_at = case when tenant_plans.trial_ends_at is distinct from excluded.trial_ends_at then null else tenant_plans.trial_notice_sent_at end,
    trial_ended_notice_at = case when tenant_plans.trial_ends_at is distinct from excluded.trial_ends_at then null else tenant_plans.trial_ended_notice_at end;');
  end if;
end $$;

-- La notificación "trial_ended" también llega al móvil.
do $$
declare v_def text := pg_get_functiondef('public.kf_notifications_push'::regproc);
begin
  if position('''trial_ended''' in v_def) = 0 then
    if position('''membership_expiring'', ''membership_expired'')' in v_def) = 0 then
      raise exception 'kf_notifications_push: no se encontró el texto a reemplazar';
    end if;
    execute replace(v_def, '''membership_expiring'', ''membership_expired'')', '''membership_expiring'', ''membership_expired'', ''trial_ended'')');
  end if;
end $$;

-- Se revisa cada hora, así llega el mismo día en que termina.
select cron.schedule('kinflow-prueba-terminada', '23 * * * *', 'select public.kf_trial_ended_notices()');
