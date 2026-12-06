-- Lista de espera configurable (06/12/2026). APLICADA en Supabase el 06/12/2026 (kinflow_lista_espera_y_cancelacion).
-- settings.waitlistMode: 'auto' (por defecto) = se apunta sola la primera de la lista, se descuenta el crédito
--   y le llega "¡Ya tienes plaza!" (waitlist_promoted, con push); 'offer' = se le ofrece como antes.
-- settings.waitlistOfferMinutes: 15 (por defecto), 30 o 60, para el modo 'offer'.
-- settings.lateCancelPolicy: 'charge' (por defecto) = cancelar tarde se permite y descuenta la clase;
--   'block' = el socio ya no puede cancelar dentro del plazo (avisa al gimnasio y el dueño lo quita).
-- Si la lista de espera le dio el lugar ya dentro del plazo (autoPromotedLate), puede cancelar gratis.

create or replace function public.kf_offer_next(t uuid, p_session text)
 returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_s jsonb;
  v_start timestamptz;
  v_free int;
  v_cand record;
  v_mem record;
  v_exp timestamptz;
  v_made int := 0;
  v_mode text;
  v_minutes int;
  v_window numeric;
  v_late boolean;
begin
  select data into v_s from public.records where tenant_id = t and collection = 'class_sessions' and id = p_session;
  if v_s is null or v_s->>'status' = 'cancelled' then return 0; end if;
  v_start := public.kf_session_start(t, v_s);
  if v_start <= now() then return 0; end if;
  select case when data->'settings'->>'waitlistMode' = 'offer' then 'offer' else 'auto' end,
         case when (data->'settings'->>'waitlistOfferMinutes') in ('30', '60') then (data->'settings'->>'waitlistOfferMinutes')::int else 15 end
    into v_mode, v_minutes from public.tenants where id = t;
  select coalesce((data->'settings'->>'cancellationWindowHours')::numeric, 1) into v_window from public.tenants where id = t;
  v_late := v_start - now() < make_interval(secs => (v_window * 3600)::double precision);
  select coalesce((v_s->>'capacity')::int, 0) - count(*) into v_free
    from public.records where tenant_id = t and collection = 'bookings'
     and data->>'sessionId' = p_session and data->>'status' in ('confirmed', 'offered');
  for v_cand in
    select id, data from public.records
     where tenant_id = t and collection = 'bookings' and data->>'sessionId' = p_session and data->>'status' = 'waitlist'
     order by coalesce((data->>'position')::int, 0), data->>'createdAt'
  loop
    exit when v_free <= 0;
    select * into v_mem from public.kf_active_membership(t, v_cand.data->>'userId');
    continue when v_mem.m_id is null;
    continue when v_mem.plan->>'type' = 'credits' and coalesce((v_mem.m_data->>'creditsRemaining')::int, 0) <= 0;
    if v_mode = 'auto' then
      if v_mem.plan->>'type' = 'credits' then
        update public.records set data = data || jsonb_build_object('creditsRemaining', (v_mem.m_data->>'creditsRemaining')::int - 1, 'updatedAt', public.kf_now_text())
         where tenant_id = t and collection = 'memberships' and id = v_mem.m_id;
      end if;
      update public.records set data = (data - 'position' - 'offerExpiresAt') || jsonb_build_object(
          'status', 'confirmed', 'autoPromoted', true, 'autoPromotedLate', v_late, 'updatedAt', public.kf_now_text())
       where tenant_id = t and collection = 'bookings' and id = v_cand.id;
      perform public.kf_notify(t, v_cand.data->>'userId', 'waitlist_promoted',
        '¡Ya tienes plaza!',
        format('Te apuntamos a %s. %s', public.kf_session_label(t, v_s),
          case when v_late then 'Si al final no puedes ir, cancélala desde Reservas: no se te descontará.'
               else 'Si al final no puedes ir, cancela la reserva para dejarle el lugar a otra persona.' end));
    else
      v_exp := least(now() + make_interval(mins => v_minutes), v_start);
      update public.records set data = (data - 'position') || jsonb_build_object(
          'status', 'offered',
          'offerExpiresAt', to_char(v_exp at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'updatedAt', public.kf_now_text())
       where tenant_id = t and collection = 'bookings' and id = v_cand.id;
      perform public.kf_notify(t, v_cand.data->>'userId', 'waitlist_offer',
        '¡Se liberó un lugar!',
        format('%s. Confírmalo antes de las %s h o pasará a la siguiente persona.',
          public.kf_session_label(t, v_s), to_char(v_exp at time zone public.kf_tenant_tz(t), 'HH24:MI')));
    end if;
    v_free := v_free - 1;
    v_made := v_made + 1;
  end loop;
  perform public.kf_renumber_waitlist(t, p_session);
  return v_made;
end $function$;

-- kf_cancel_booking: política de cancelación tarde y excepción para quien entró tarde desde la lista de espera.
do $mig$
declare d text;
begin
  select pg_get_functiondef('public.kf_cancel_booking(uuid,text)'::regprocedure) into d;
  if position('lateCancelPolicy' in d) = 0 then
    d := replace(d, $a$v_charged := not v_staff and v_was_confirmed$a$,
                    $b$v_charged := not v_staff and v_was_confirmed and not coalesce((v_b->>'autoPromotedLate')::boolean, false)$b$);
    d := replace(d, $a$  update public.records set data = (data - 'position' - 'offerExpiresAt') || jsonb_build_object('status', 'cancelled', 'updatedAt', public.kf_now_text())
   where tenant_id = t and collection = 'bookings' and id = p_booking;$a$,
                    $b$  if v_charged and (select data->'settings'->>'lateCancelPolicy' from public.tenants where id = t) = 'block' then
    return jsonb_build_object('ok', false, 'reason', format(
      'Ya no puedes cancelar: faltan menos de %s para la clase. Si no puedes venir, avisa al %s.',
      case when v_window = 1 then '1 hora' else rtrim(to_char(v_window, 'FM999990.##'), '.') || ' horas' end,
      coalesce(nullif((select data->'settings'->>'placeWord' from public.tenants where id = t), ''), 'gimnasio')));
  end if;

  update public.records set data = (data - 'position' - 'offerExpiresAt') || jsonb_build_object('status', 'cancelled', 'updatedAt', public.kf_now_text())
   where tenant_id = t and collection = 'bookings' and id = p_booking;$b$);
    if position('lateCancelPolicy' in d) = 0 or position('autoPromotedLate' in d) = 0 then
      raise exception 'no se encontró el texto a cambiar';
    end if;
    execute d;
  end if;
end $mig$;
