-- PENDIENTE DE APLICAR en Supabase (zkbdwngmttgfstquzuek). Recordatorios automáticos de cuota (03/12/2026).
-- 3 días antes, el día del vencimiento y al quedar vencida (hasta 30 días): aviso en la app + push + email.
-- No son cuotas: clase de prueba (oncePerMember), clase suelta (créditos <= 1) ni planes gratis.
-- Además: kf_book_session explica que la cuota está vencida en vez de "Sin membresía activa".
-- Después de aplicarla: desplegar kf-email con el tipo 'fee' (ver supabase/pendiente/kf-email-fee.ts).

create or replace function public.kf_money(p_amount numeric, p_currency text)
returns text language sql immutable set search_path to 'public' as $$
  select case when coalesce(p_currency, 'EUR') = 'ARS'
    then '$ ' || replace(to_char(round(p_amount), 'FM999,999,999'), ',', '.')
    else replace(case when p_amount = trunc(p_amount) then to_char(p_amount, 'FM999999999') else to_char(p_amount, 'FM999999990.00') end, '.', ',')
         || case when coalesce(p_currency, 'EUR') = 'USD' then ' US$' else ' €' end
  end
$$;

-- Cuota vencida de una persona (su última membresía, si ya pasó la fecha y es una cuota). Null si no.
create or replace function public.kf_expired_fee_end(t uuid, p_user text)
returns date language sql stable security definer set search_path to 'public' as $$
  select (m.data->>'endDate')::date
    from public.records m
    join public.records p on p.tenant_id = t and p.collection = 'membership_plans' and p.id = m.data->>'planId'
   where m.tenant_id = t and m.collection = 'memberships' and m.data->>'userId' = p_user
     and coalesce(m.data->>'status', '') <> 'cancelled'
     and coalesce((p.data->>'priceMonthly')::numeric, 0) > 0
     and coalesce((p.data->>'oncePerMember')::boolean, false) = false
   order by m.data->>'endDate' desc
   limit 1
$$;

create or replace function public.kf_fee_notices()
returns int language plpgsql security definer set search_path to 'public' as $$
declare
  r record;
  v_count int := 0;
  v_state text;
  v_key text;
  v_title text;
  v_body text;
  v_what text;
  v_place text;
  v_nid text;
  v_now text := public.kf_now_text();
begin
  for r in
    with tz as (
      select t.id as tenant_id, t.data as tdata,
             (now() at time zone public.kf_tenant_tz(t.id))::date as today
        from public.tenants t
       where not public.kf_plan_blocked(t.id)
    ),
    latest as (
      select distinct on (m.tenant_id, m.data->>'userId')
             m.tenant_id, m.id as m_id, m.data as m, tz.tdata, tz.today
        from public.records m join tz on tz.tenant_id = m.tenant_id
       where m.collection = 'memberships' and coalesce(m.data->>'status', '') <> 'cancelled'
       order by m.tenant_id, m.data->>'userId', m.data->>'endDate' desc, m.data->>'createdAt' desc
    )
    select l.*, p.data as plan, u.data as u,
           ((l.m->>'endDate')::date - l.today) as days
      from latest l
      join public.records p on p.tenant_id = l.tenant_id and p.collection = 'membership_plans' and p.id = l.m->>'planId'
      join public.records u on u.tenant_id = l.tenant_id and u.collection = 'users' and u.id = l.m->>'userId'
     where u.data->>'role' = 'member'
       and coalesce((p.data->>'priceMonthly')::numeric, 0) > 0
       and coalesce((p.data->>'oncePerMember')::boolean, false) = false
       and not (p.data->>'type' = 'credits' and coalesce((p.data->>'creditsPerMonth')::numeric, 0) <= 1)
       and ((l.m->>'endDate')::date - l.today) between -30 and 3
  loop
    v_state := case when r.days < 0 then 'expired' when r.days = 0 then 'today' else 'soon' end;
    v_key := format('fee:%s:%s:%s', r.m_id, r.m->>'endDate', v_state);
    continue when exists (
      select 1 from public.records n
       where n.tenant_id = r.tenant_id and n.collection = 'notifications'
         and n.data->>'userId' = r.m->>'userId' and n.data->>'dedupeKey' = v_key);
    v_place := coalesce(nullif(r.tdata->'settings'->>'placeWord', ''), 'gimnasio');
    v_what := format('%s, %s', r.plan->>'name',
      public.kf_money((r.plan->>'priceMonthly')::numeric, r.tdata->'settings'->>'currency'));
    if v_state = 'expired' then
      v_title := 'Tu cuota está vencida';
      v_body := format('Tu cuota (%s) venció el %s. Hasta renovarla no puedes reservar clases. Pásate por el %s para renovarla.',
        v_what, to_char((r.m->>'endDate')::date, 'DD/MM'), v_place);
    elsif v_state = 'today' then
      v_title := 'Tu cuota vence hoy';
      v_body := format('Tu cuota (%s) vence hoy. Renuévala en el %s para seguir reservando tus clases.', v_what, v_place);
    else
      v_title := 'Tu cuota vence pronto';
      v_body := format('Tu cuota (%s) vence el %s. Renuévala en el %s para seguir reservando tus clases.',
        v_what, to_char((r.m->>'endDate')::date, 'DD/MM'), v_place);
    end if;
    v_nid := gen_random_uuid()::text;
    insert into public.records (tenant_id, collection, id, data)
    values (r.tenant_id, 'notifications', v_nid, jsonb_build_object(
      'id', v_nid, 'tenantId', r.tenant_id::text, 'userId', r.m->>'userId',
      'type', case when v_state = 'expired' then 'membership_expired' else 'membership_expiring' end,
      'title', v_title, 'body', v_body, 'read', false, 'linkTo', '/membresia', 'dedupeKey', v_key,
      'createdAt', v_now, 'updatedAt', v_now));
    perform public.kf_email('fee', v_nid);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

revoke execute on function public.kf_fee_notices() from public, anon, authenticated;
revoke execute on function public.kf_expired_fee_end(uuid, text) from public, anon, authenticated;

-- Push también para los recordatorios de cuota.
create or replace function public.kf_notifications_push()
 returns trigger language plpgsql security definer
 set search_path to 'public', 'vault', 'extensions'
as $function$
begin
  if new.collection = 'notifications'
     and new.data->>'type' in ('waitlist_offer', 'waitlist_offer_expired', 'waitlist_promoted', 'session_cancelled',
                               'order_ready', 'platform_new_box', 'membership_expiring', 'membership_expired')
     and exists (select 1 from public.push_subscriptions s where s.tenant_id = new.tenant_id and s.app_user_id = new.data->>'userId') then
    perform net.http_post(
      url := 'https://zkbdwngmttgfstquzuek.supabase.co/functions/v1/kf-push',
      headers := jsonb_build_object('Content-Type', 'application/json'),
      body := jsonb_build_object(
        'secret', (select decrypted_secret from vault.decrypted_secrets where name = 'kf_push_secret'),
        'tenant_id', new.tenant_id,
        'notification_id', new.id)
    );
  end if;
  return new;
end $function$;

-- Todos los días a las 09:13 de Madrid (08:13 UTC en invierno).
select cron.unschedule(jobid) from cron.job where jobname = 'kinflow-recordatorio-cuotas';
select cron.schedule('kinflow-recordatorio-cuotas', '13 8 * * *', 'select public.kf_fee_notices()');

-- kf_book_session: en el bloque "if v_mem.m_id is null", cambiar el mensaje del socio por:
--   case when v_target = v_me then
--     coalesce(
--       (select format('Tu cuota venció el %s. Renuévala en el %s para volver a reservar.',
--                      to_char(e, 'DD/MM'),
--                      coalesce(nullif((select data->'settings'->>'placeWord' from public.tenants where id = t), ''), 'gimnasio'))
--          from public.kf_expired_fee_end(t, v_target) e
--         where e < (now() at time zone public.kf_tenant_tz(t))::date),
--       'Sin membresía activa')
--   else 'Esa persona no tiene un plan activo. Asígnale un plan primero.' end
-- (El bloqueo ya existe: sin membresía vigente no se puede reservar.)
