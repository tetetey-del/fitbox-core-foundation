-- Plan cobrado que empieza más adelante (06/12/2026): al reservar antes de tiempo, el socio ve
-- "Tu plan empieza el DD/MM. Desde ese día puedes reservar." en vez de "Sin membresía activa".
do $mig$
declare d text;
begin
  select pg_get_functiondef('public.kf_book_session(uuid,text,text)'::regprocedure) into d;
  if position('Tu plan empieza el' in d) = 0 then
    d := replace(d, $a$          'Sin membresía activa')$a$,
      $b$          (select format('Tu plan empieza el %s. Desde ese día puedes reservar.', to_char(min((m.data->>'startDate')::date), 'DD/MM'))
             from public.records m
            where m.tenant_id = t and m.collection = 'memberships' and m.data->>'userId' = v_target
              and m.data->>'status' = 'active' and (m.data->>'startDate')::date > v_today
           having count(*) > 0),
          'Sin membresía activa')$b$);
    if position('Tu plan empieza el' in d) = 0 then raise exception 'no se encontró el texto a cambiar'; end if;
    execute d;
  end if;
end $mig$;
