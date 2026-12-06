-- Plan Pro: hasta 150 socios (fuera de la prueba). Starter sigue con 50 socios, 1 coach y 1 admin.
-- Durante la prueba no se corta nada: la app avisa que, con más de 150, corresponde el Business.
create or replace function public.kf_records_plan_limits()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_plan text;
  v_status text;
  v_role text := new.data->>'role';
  v_count int;
begin
  if new.collection <> 'users' then return new; end if;
  if tg_op = 'UPDATE' and coalesce(old.data->>'role', '') = coalesce(v_role, '') then return new; end if;
  select plan, status into v_plan, v_status from public.tenant_plans where tenant_id = new.tenant_id;
  v_plan := coalesce(v_plan, 'pro');
  if v_plan not in ('starter', 'pro') then return new; end if;
  if v_plan = 'pro' and (coalesce(v_status, 'trial') = 'trial' or v_role <> 'member') then return new; end if;
  select count(*) into v_count from public.records
   where tenant_id = new.tenant_id and collection = 'users' and id <> new.id
     and data->>'role' = v_role and coalesce(data->>'status', 'active') <> 'suspended';
  if v_plan = 'pro' then
    if v_count >= 150 then raise exception 'KF_LIMIT_MEMBERS'; end if;
    return new;
  end if;
  if v_role = 'member' and v_count >= 50 then raise exception 'KF_LIMIT_MEMBERS'; end if;
  if v_role = 'coach' and v_count >= 1 then raise exception 'KF_LIMIT_COACHES'; end if;
  if v_role = 'admin' and v_count >= 1 then raise exception 'KF_LIMIT_ADMINS'; end if;
  return new;
end $function$;
