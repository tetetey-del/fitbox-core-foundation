-- "Crear mi gimnasio" con un email que ya figura como socio o coach de un gimnasio (y que todavía no entró
-- a la app): casi seguro fue sin querer. En vez de crear un gimnasio nuevo, se lo suma a ese gimnasio,
-- como si hubiera aceptado la invitación, y se le deja un aviso explicándolo. No se avisa a la plataforma.
-- La cuenta solo se puede usar después de confirmar el email, así que nadie entra a una ficha ajena.
do $do$
declare
  v_def text := pg_get_functiondef('public.kf_handle_new_user'::regproc);
  v_old text := $o$  if meta ? 'box_name' then
    v_tenant := gen_random_uuid();$o$;
  v_new text := $n$  if meta ? 'box_name' then
    -- ¿Ya figura como socio/coach de un gimnasio con este email y todavía no entró? Se lo suma ahí.
    select r.tenant_id, r.id, r.data into v_existing
      from public.records r
     where r.collection = 'users' and lower(r.data->>'email') = v_email
       and coalesce(r.data->>'role', 'member') in ('member', 'coach')
       and not exists (select 1 from public.tenant_users tu where tu.tenant_id = r.tenant_id and tu.app_user_id = r.id)
     order by exists (select 1 from public.records i where i.tenant_id = r.tenant_id and i.collection = 'invitations'
                        and i.data->>'status' = 'pending'
                        and (i.data->>'memberId' = r.id or lower(i.data->>'email') = v_email)) desc,
              r.data->>'createdAt' desc nulls last
     limit 1;
    if v_existing.id is not null then
      v_tenant := v_existing.tenant_id;
      v_app_user := v_existing.id;
      v_role := coalesce(v_existing.data->>'role', 'member');
      update public.records
         set data = data || jsonb_build_object('updatedAt', v_now)
           || case when coalesce(data->>'status', '') = 'suspended' then '{}'::jsonb else jsonb_build_object('status', 'active') end
       where tenant_id = v_tenant and collection = 'users' and id = v_app_user;
      insert into public.tenant_users (tenant_id, user_id, app_user_id, role) values (v_tenant, new.id, v_app_user, v_role);
      update public.records
         set data = data || jsonb_build_object('status', 'accepted', 'acceptedByUserId', v_app_user, 'updatedAt', v_now)
       where tenant_id = v_tenant and collection = 'invitations' and data->>'status' = 'pending'
         and coalesce(data->>'planId', '') = ''
         and (data->>'memberId' = v_app_user or lower(data->>'email') = v_email);
      insert into public.records (tenant_id, collection, id, data)
      select v_tenant, 'notifications', x.id, jsonb_build_object('id', x.id, 'tenantId', v_tenant::text, 'userId', v_app_user,
          'type', 'joined_existing_box', 'read', false, 'linkTo', '/dashboard',
          'title', 'Bienvenida a la app de ' || coalesce(t.data->>'name', 'tu gimnasio'),
          'body', 'Ya figurabas en ' || coalesce(t.data->>'name', 'tu gimnasio') || ' con este email, así que te sumamos directo a su app en vez de crear un gimnasio nuevo. Si lo que querías era abrir tu propio gimnasio en Kinflow, escríbenos a hola@kinflow.es.',
          'createdAt', v_now, 'updatedAt', v_now)
        from (select gen_random_uuid()::text as id) x, public.tenants t where t.id = v_tenant;
      return new;
    end if;

    v_tenant := gen_random_uuid();$n$;
begin
  if position(v_old in v_def) = 0 then raise exception 'no encontré el bloque de box_name'; end if;
  execute replace(v_def, v_old, v_new);
end $do$;
