-- PENDIENTE DE APLICAR en Supabase (proyecto zkbdwngmttgfstquzuek).
-- Una cuenta que YA existe en Kinflow se une a un box con una invitación, sin crear otra cuenta.
-- Hace lo mismo que kf_handle_new_user cuando llega invitation_code.
-- La usa la opción "Ya tengo cuenta" de la pantalla /invitacion/<código>.

create or replace function public.kf_join_with_invitation(p_code text, p_phone text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_name text;
  v_now text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_tenant uuid;
  v_app_user text;
  v_inv record;
  v_plan jsonb;
  v_existing record;
  v_role text;
  v_start date := current_date;
  v_months int;
begin
  if v_uid is null then raise exception 'KF_NOT_LOGGED_IN'; end if;
  select lower(u.email), coalesce(u.raw_user_meta_data->>'name', '') into v_email, v_name
    from auth.users u where u.id = v_uid;

  select r.tenant_id, r.id, r.data into v_inv
    from public.records r
   where r.collection = 'invitations' and upper(r.data->>'code') = upper(trim(p_code))
   for update;
  if v_inv is null then raise exception 'KF_INVITATION_NOT_FOUND'; end if;
  v_tenant := v_inv.tenant_id;

  -- Ya es parte de ese box: no se crea nada, solo entra.
  if exists (select 1 from public.tenant_users tu where tu.tenant_id = v_tenant and tu.user_id = v_uid) then
    return v_tenant;
  end if;

  if v_inv.data->>'status' <> 'pending' then raise exception 'KF_INVITATION_USED'; end if;
  if (v_inv.data->>'expiresAt')::timestamptz < now() then raise exception 'KF_INVITATION_EXPIRED'; end if;
  if coalesce(v_inv.data->>'email', '') <> '' and lower(v_inv.data->>'email') <> v_email then
    raise exception 'KF_INVITATION_EMAIL';
  end if;
  v_role := coalesce(v_inv.data->>'role', 'member');

  -- ¿El box ya lo había cargado con ese email? Se usa esa ficha.
  select r.id, r.data into v_existing from public.records r
   where r.tenant_id = v_tenant and r.collection = 'users' and lower(r.data->>'email') = v_email
     and not exists (select 1 from public.tenant_users tu where tu.tenant_id = v_tenant and tu.app_user_id = r.id)
   limit 1;
  if v_existing is not null then
    v_app_user := v_existing.id;
    update public.records set data = data || jsonb_build_object('status', 'active', 'role', v_role, 'updatedAt', v_now)
      || case when coalesce(p_phone, '') <> ''
           then jsonb_build_object('profile', coalesce(data->'profile', '{}'::jsonb) || jsonb_build_object('phone', p_phone))
           else '{}'::jsonb end
     where tenant_id = v_tenant and collection = 'users' and id = v_app_user;
  else
    v_app_user := gen_random_uuid()::text;
    insert into public.records (tenant_id, collection, id, data) values (v_tenant, 'users', v_app_user,
      jsonb_build_object('id', v_app_user, 'tenantId', v_tenant::text, 'name', coalesce(nullif(v_name, ''), v_email),
        'email', v_email, 'role', v_role, 'status', 'active', 'createdAt', v_now, 'updatedAt', v_now)
      || case when coalesce(p_phone, '') <> ''
           then jsonb_build_object('profile', jsonb_build_object('phone', p_phone)) else '{}'::jsonb end);
  end if;

  insert into public.tenant_users (tenant_id, user_id, app_user_id, role)
    values (v_tenant, v_uid, v_app_user, v_role);

  update public.records set data = data || jsonb_build_object('status', 'accepted', 'acceptedByUserId', v_app_user, 'updatedAt', v_now)
   where tenant_id = v_tenant and collection = 'invitations' and id = v_inv.id;

  -- Plan preasignado en la invitación.
  if v_role = 'member' and coalesce(v_inv.data->>'planId', '') <> '' then
    select r.data into v_plan from public.records r
     where r.tenant_id = v_tenant and r.collection = 'membership_plans' and r.id = v_inv.data->>'planId';
    if v_plan is not null then
      v_months := coalesce((v_plan->>'durationMonths')::int, 1);
      insert into public.records (tenant_id, collection, id, data) values (v_tenant, 'memberships', gen_random_uuid()::text,
        jsonb_build_object('tenantId', v_tenant::text, 'userId', v_app_user, 'planId', v_plan->>'id',
          'startDate', to_char(v_start, 'YYYY-MM-DD'),
          'endDate', to_char(v_start + make_interval(months => v_months), 'YYYY-MM-DD'),
          'status', 'active', 'createdAt', v_now, 'updatedAt', v_now)
        || case when v_plan->>'type' = 'credits'
             then jsonb_build_object('creditsRemaining', coalesce((v_plan->>'creditsPerMonth')::int, 0)) else '{}'::jsonb end);
      update public.records set data = data || jsonb_build_object('id', id)
       where tenant_id = v_tenant and collection = 'memberships' and data->>'id' is null;
    end if;
  end if;
  return v_tenant;
end $function$;

revoke all on function public.kf_join_with_invitation(text, text) from public, anon;
grant execute on function public.kf_join_with_invitation(text, text) to authenticated;
