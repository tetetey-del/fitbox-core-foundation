-- Datos para que los boxes le paguen a la plataforma (transferencia / Bizum).
-- Los carga la plataforma desde /plataforma; la dueña de un box los ve solo en lo que tiene que ver con pagar.
create table if not exists public.platform_settings (
  id int primary key default 1 check (id = 1),
  pay_holder text,
  pay_iban text,
  pay_bizum text,
  pay_note text,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (id) values (1) on conflict do nothing;
alter table public.platform_settings enable row level security;
drop policy if exists platform_settings_select on public.platform_settings;
create policy platform_settings_select on public.platform_settings for select using (public.kf_is_platform_admin());
grant select on public.platform_settings to authenticated;

-- La plataforma guarda sus datos de pago.
create or replace function public.kf_platform_set_payment_info(p_holder text, p_iban text, p_bizum text, p_note text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not public.kf_is_platform_admin() then raise exception 'KF_FORBIDDEN'; end if;
  insert into public.platform_settings (id) values (1) on conflict do nothing;
  update public.platform_settings
     set pay_holder = nullif(trim(coalesce(p_holder, '')), ''),
         pay_iban = nullif(upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g')), ''),
         pay_bizum = nullif(trim(coalesce(p_bizum, '')), ''),
         pay_note = nullif(trim(coalesce(p_note, '')), ''),
         updated_at = now()
   where id = 1;
  return jsonb_build_object('ok', true);
end $function$;

-- La dueña (admin) de un box, o la plataforma, leen los datos de pago.
create or replace function public.kf_payment_info(t uuid)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select case when public.kf_role(t) = 'admin' or public.kf_is_platform_admin() then
    (select jsonb_build_object('holder', pay_holder, 'iban', pay_iban, 'bizum', pay_bizum, 'note', pay_note)
       from public.platform_settings where id = 1)
  else null end
$function$;

revoke all on function public.kf_platform_set_payment_info(text, text, text, text) from public, anon;
revoke all on function public.kf_payment_info(uuid) from public, anon;
grant execute on function public.kf_platform_set_payment_info(text, text, text, text) to authenticated;
grant execute on function public.kf_payment_info(uuid) to authenticated;
