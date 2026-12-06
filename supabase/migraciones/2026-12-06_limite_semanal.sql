-- Límite semanal de reservas por plan (06/12/2026).
-- membership_plans.data.maxBookingsPerWeek: cuántas clases por semana (lunes a domingo) puede reservar el socio
-- por su cuenta (vacío o 0 = sin límite). El dueño y los coaches pueden apuntarlo igual.
-- Cuentan las reservas confirmadas, ofrecidas y en lista de espera de esa semana.
do $mig$
declare d text;
begin
  select pg_get_functiondef('public.kf_book_session(uuid,text,text)'::regprocedure) into d;
  if position('maxBookingsPerWeek' in d) = 0 then
    d := replace(d, $a$    if v_needs and v_credits <= 0 then
      return jsonb_build_object('ok', false, 'reason',
        case when v_target = v_me then 'Sin créditos disponibles este ciclo' else 'Esa persona no tiene créditos disponibles.' end);
    end if;
  end if;
$a$, $b$    if v_needs and v_credits <= 0 then
      return jsonb_build_object('ok', false, 'reason',
        case when v_target = v_me then 'Sin créditos disponibles este ciclo' else 'Esa persona no tiene créditos disponibles.' end);
    end if;
  end if;

  -- Límite semanal del plan: solo cuando reserva el propio socio (el staff puede apuntarlo igual).
  if v_target = v_me and v_role not in ('admin', 'coach')
     and coalesce(nullif(v_mem.plan->>'maxBookingsPerWeek', '')::numeric::int, 0) > 0
     and (select count(*) from public.records b
            join public.records ss on ss.tenant_id = t and ss.collection = 'class_sessions' and ss.id = b.data->>'sessionId'
           where b.tenant_id = t and b.collection = 'bookings' and b.data->>'userId' = v_target
             and b.data->>'status' <> 'cancelled' and coalesce(ss.data->>'status', '') <> 'cancelled'
             and (ss.data->>'date')::date between date_trunc('week', v_date)::date and date_trunc('week', v_date)::date + 6)
         >= (v_mem.plan->>'maxBookingsPerWeek')::numeric::int then
    return jsonb_build_object('ok', false, 'reason', format(
      'Tu plan es de %1$s por semana y ya tienes %1$s reservadas esta semana (de lunes a domingo). Si quieres venir otro día, pídeselo al %2$s.',
      case when (v_mem.plan->>'maxBookingsPerWeek')::numeric::int = 1 then '1 clase' else ((v_mem.plan->>'maxBookingsPerWeek')::numeric::int)::text || ' clases' end,
      coalesce(nullif((select data->'settings'->>'placeWord' from public.tenants where id = t), ''), 'gimnasio')));
  end if;
$b$);
    if position('maxBookingsPerWeek' in d) = 0 then raise exception 'no se encontró el texto a cambiar'; end if;
    execute d;
  end if;
end $mig$;
