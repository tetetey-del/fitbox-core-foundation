-- Opción del gimnasio: "Los socios pueden reservar más de una clase de la misma actividad el mismo día".
-- tenants.data.settings.multipleBookingsPerDay = true → kf_book_session no aplica la regla
-- "una vez por actividad y día". Por defecto (vacío o false) la regla sigue igual.

create or replace function public.kf_book_session(t uuid, p_session text, p_user text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_role text := public.kf_role(t);
  v_me text := public.kf_app_user(t);
  v_target text;
  v_bypass boolean := false;
  v_s jsonb;
  v_tpl jsonb;
  v_now text := public.kf_now_text();
  v_other record;
  v_mem record;
  v_needs boolean;
  v_credits int;
  v_confirmed int;
  v_waiting int;
  v_id text := gen_random_uuid()::text;
  v_booking jsonb;
  v_today date := (now() at time zone public.kf_tenant_tz(t))::date;
  v_days int;
  v_date date;
  v_multi boolean;
begin
  if v_role is null then return jsonb_build_object('ok', false, 'reason', 'No tienes acceso a este box'); end if;
  if public.kf_plan_blocked(t) then
    return jsonb_build_object('ok', false, 'reason', 'La app del box no está disponible por el momento. Consulta en recepción.');
  end if;
  -- El dueño puede apuntar a otra persona en cualquier fecha; el coach, solo en clases de hoy; el socio, solo a sí mismo.
  if p_user is not null and p_user <> v_me then
    if v_role not in ('admin', 'coach') then
      return jsonb_build_object('ok', false, 'reason', 'Solo el staff puede apuntar a otras personas');
    end if;
    v_target := p_user;
  else
    v_target := v_me;
  end if;

  perform public.kf_expire_offers(t);
  -- Una reserva a la vez por clase (evita pasarse del cupo si reservan dos a la vez).
  perform pg_advisory_xact_lock(hashtext(t::text || ':' || p_session));

  select data into v_s from public.records where tenant_id = t and collection = 'class_sessions' and id = p_session;
  if v_s is null then return jsonb_build_object('ok', false, 'reason', 'La sesión no existe'); end if;
  if v_s->>'status' = 'cancelled' then return jsonb_build_object('ok', false, 'reason', 'La sesión está cancelada'); end if;
  if public.kf_session_start(t, v_s) <= now() then return jsonb_build_object('ok', false, 'reason', 'Esta clase ya pasó'); end if;

  v_date := (v_s->>'date')::date;
  if v_target <> v_me and v_role = 'coach' and v_date <> v_today then
    return jsonb_build_object('ok', false, 'reason', 'Los coaches solo pueden apuntar a alguien en las clases del día.');
  end if;
  -- Límite de días de antelación (días de calendario contando hoy). No aplica al dueño ni al staff apuntando a otro.
  if v_target = v_me and v_role <> 'admin' then
    select nullif(greatest(coalesce((data->'settings'->>'bookingWindowDays')::numeric::int, 0), 0), 0)
      into v_days from public.tenants where id = t;
    if v_days is not null and v_date > v_today + (v_days - 1) then
      return jsonb_build_object('ok', false, 'reason',
        case when v_days = 1 then 'Las reservas se abren el mismo día de la clase.'
        else format('Las reservas se abren con %s días de antelación. Podrás reservar esta clase desde el %s.',
          v_days, to_char(v_date - (v_days - 1), 'DD/MM')) end);
    end if;
  end if;

  if exists (select 1 from public.records where tenant_id = t and collection = 'bookings'
             and data->>'sessionId' = p_session and data->>'userId' = v_target and data->>'status' <> 'cancelled') then
    return jsonb_build_object('ok', false, 'reason', 'Ya tienes una reserva en esta sesión');
  end if;

  -- Una vez por actividad y día (misma plantilla, o mismo tipo salvo "otro"), salvo que el gimnasio permita varias.
  select coalesce((data->'settings'->>'multipleBookingsPerDay')::boolean, false) into v_multi from public.tenants where id = t;
  if not coalesce(v_multi, false) then
    select data into v_tpl from public.records where tenant_id = t and collection = 'class_templates' and id = v_s->>'templateId';
    select os.data as s, ot.data as tpl into v_other
      from public.records os
      left join public.records ot on ot.tenant_id = t and ot.collection = 'class_templates' and ot.id = os.data->>'templateId'
      join public.records ob on ob.tenant_id = t and ob.collection = 'bookings'
           and ob.data->>'sessionId' = os.id and ob.data->>'userId' = v_target and ob.data->>'status' <> 'cancelled'
     where os.tenant_id = t and os.collection = 'class_sessions' and os.id <> p_session
       and os.data->>'date' = v_s->>'date' and coalesce(os.data->>'status', '') <> 'cancelled'
       and (os.data->>'templateId' = v_s->>'templateId'
            or (v_tpl is not null and ot.data is not null and v_tpl->>'type' <> 'otro' and ot.data->>'type' = v_tpl->>'type'))
     limit 1;
    if v_other.s is not null then
      return jsonb_build_object('ok', false, 'reason',
        format('Ya tienes %s ese día a las %s. Solo puedes reservar una vez por actividad y día.',
          coalesce(v_other.tpl->>'name', v_tpl->>'name', 'esa actividad'), v_other.s->>'startTime'));
    end if;
  end if;

  select * into v_mem from public.kf_active_membership(t, v_target);
  v_needs := v_mem.plan is not null and v_mem.plan->>'type' = 'credits';
  v_credits := coalesce((v_mem.m_data->>'creditsRemaining')::int, 0);
  if not v_bypass then
    if v_mem.m_id is null then
      return jsonb_build_object('ok', false, 'reason',
        case when v_target = v_me then coalesce(
          (select format('Tu cuota venció el %s. Renuévala en el %s para volver a reservar.', to_char(e, 'DD/MM'),
                         coalesce(nullif((select data->'settings'->>'placeWord' from public.tenants where id = t), ''), 'gimnasio'))
             from public.kf_expired_fee_end(t, v_target) e
            where e < v_today),
          'Sin membresía activa') else 'Esa persona no tiene un plan activo. Asígnale un plan primero.' end);
    end if;
    if v_needs and v_credits <= 0 then
      return jsonb_build_object('ok', false, 'reason',
        case when v_target = v_me then 'Sin créditos disponibles este ciclo' else 'Esa persona no tiene créditos disponibles.' end);
    end if;
  end if;

  select count(*) filter (where data->>'status' in ('confirmed', 'offered')), count(*) filter (where data->>'status' = 'waitlist')
    into v_confirmed, v_waiting
    from public.records where tenant_id = t and collection = 'bookings' and data->>'sessionId' = p_session;

  if v_confirmed < coalesce((v_s->>'capacity')::int, 0) then
    if not v_bypass and v_needs then
      update public.records set data = data || jsonb_build_object('creditsRemaining', v_credits - 1, 'updatedAt', v_now)
       where tenant_id = t and collection = 'memberships' and id = v_mem.m_id;
    end if;
    v_booking := jsonb_build_object('id', v_id, 'tenantId', t::text, 'sessionId', p_session, 'userId', v_target,
      'status', 'confirmed', 'createdAt', v_now, 'updatedAt', v_now)
      || case when v_bypass then jsonb_build_object('addedByStaff', true) else '{}'::jsonb end;
  else
    v_booking := jsonb_build_object('id', v_id, 'tenantId', t::text, 'sessionId', p_session, 'userId', v_target,
      'status', 'waitlist', 'position', v_waiting + 1, 'createdAt', v_now, 'updatedAt', v_now)
      || case when v_bypass then jsonb_build_object('addedByStaff', true) else '{}'::jsonb end;
  end if;
  insert into public.records (tenant_id, collection, id, data) values (t, 'bookings', v_id, v_booking);
  return jsonb_build_object('ok', true, 'booking', v_booking);
end $function$;
