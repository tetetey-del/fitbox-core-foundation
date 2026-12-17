-- Cobros de la plataforma: pago mensual o anual, registro de pagos y recordatorio de cobro.
-- Los cobros los hace la plataforma a mano (transferencia/Bizum); esto solo lleva la cuenta y avisa.

-- 1) Cómo paga cada box y cuándo le toca el próximo cobro.
alter table public.tenant_plans
  add column if not exists billing_period text not null default 'monthly',
  add column if not exists next_charge_on date,
  add column if not exists charge_notice_for date;
do $$ begin
  alter table public.tenant_plans add constraint tenant_plans_billing_period_check check (billing_period in ('monthly', 'annual'));
exception when duplicate_object then null; end $$;

-- 2) Historial de pagos (solo lo ve la plataforma).
create table if not exists public.tenant_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  paid_on date not null,
  amount numeric,
  period text not null check (period in ('monthly', 'annual')),
  plan text,
  covers_until date,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists tenant_payments_tenant on public.tenant_payments (tenant_id, paid_on desc);
alter table public.tenant_payments enable row level security;
drop policy if exists tenant_payments_select on public.tenant_payments;
create policy tenant_payments_select on public.tenant_payments for select using (public.kf_is_platform_admin());

-- 3) Avisos de la plataforma con tipo: solo los de box nuevo disparan los mails de bienvenida.
alter table public.platform_alerts add column if not exists kind text not null default 'new_box';
create or replace function public.kf_platform_alerts_email()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.kind <> 'new_box' then return new; end if;
  if new.tenant_id is not null then
    perform public.kf_email('welcome', new.tenant_id::text);
  end if;
  perform public.kf_email('new_box', new.id::text);
  return new;
end $function$;

-- 4) Precio de lista. Anual = 12 meses con 20 % de descuento (igual que src/lib/plans.ts).
create or replace function public.kf_plan_price(p_plan text, p_period text, p_price_override numeric default null, p_discount_pct numeric default null)
 returns numeric
 language sql
 immutable
as $function$
  select round(
    (case when p_period = 'annual'
          then round(coalesce(p_price_override, case p_plan when 'starter' then 29 when 'business' then 99 else 59 end) * 12 * 0.8)
          else coalesce(p_price_override, case p_plan when 'starter' then 29 when 'business' then 99 else 59 end) end)
    * (1 - least(100, greatest(0, coalesce(p_discount_pct, 0))) / 100.0), 2)
$function$;

create or replace function public.kf_plan_charge(t uuid)
 returns numeric
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select public.kf_plan_price(plan, billing_period, price_override, discount_pct) from public.tenant_plans where tenant_id = t
$function$;
revoke all on function public.kf_plan_charge(uuid) from public, anon, authenticated;
grant execute on function public.kf_plan_charge(uuid) to service_role;

-- 5) Registrar un pago: queda activo y el próximo cobro se corre un mes o un año.
--    El próximo cobro cuenta desde el que tocaba (aunque pague unos días tarde); si no había
--    o hacía más de un mes que estaba sin pagar, cuenta desde el día del pago.
create or replace function public.kf_platform_record_payment(t uuid, p_paid_on date, p_period text, p_amount numeric, p_note text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_current date;
  v_plan text;
  v_base date;
  v_next date;
begin
  if not public.kf_is_platform_admin() then raise exception 'KF_FORBIDDEN'; end if;
  if p_period not in ('monthly', 'annual') or p_paid_on is null then raise exception 'KF_BAD_INPUT'; end if;
  select next_charge_on, plan into v_current, v_plan from public.tenant_plans where tenant_id = t;
  if not found then raise exception 'KF_NOT_FOUND'; end if;
  v_base := case when v_current is null or v_current < p_paid_on - 31 then p_paid_on else v_current end;
  v_next := (v_base + case when p_period = 'annual' then interval '1 year' else interval '1 month' end)::date;
  insert into public.tenant_payments (tenant_id, paid_on, amount, period, plan, covers_until, note)
  values (t, p_paid_on, p_amount, p_period, v_plan, v_next, nullif(trim(coalesce(p_note, '')), ''));
  update public.tenant_plans
     set status = 'active', billing_period = p_period, next_charge_on = v_next, charge_notice_for = null, updated_at = now()
   where tenant_id = t;
  return jsonb_build_object('ok', true, 'nextChargeOn', v_next);
end $function$;

-- 6) Cambiar a mano cómo paga y la fecha del próximo cobro.
create or replace function public.kf_platform_set_billing(t uuid, p_period text, p_next_charge_on date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not public.kf_is_platform_admin() then raise exception 'KF_FORBIDDEN'; end if;
  if p_period not in ('monthly', 'annual') then raise exception 'KF_BAD_INPUT'; end if;
  update public.tenant_plans
     set billing_period = p_period,
         charge_notice_for = case when next_charge_on is distinct from p_next_charge_on then null else charge_notice_for end,
         next_charge_on = p_next_charge_on, updated_at = now()
   where tenant_id = t;
  return jsonb_build_object('ok', true);
end $function$;

-- 7) Borrar un pago cargado por error (no cambia la fecha del próximo cobro: se corrige a mano).
create or replace function public.kf_platform_delete_payment(p_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not public.kf_is_platform_admin() then raise exception 'KF_FORBIDDEN'; end if;
  delete from public.tenant_payments where id = p_id;
  return jsonb_build_object('ok', true);
end $function$;

revoke all on function public.kf_platform_record_payment(uuid, date, text, numeric, text) from public, anon;
revoke all on function public.kf_platform_set_billing(uuid, text, date) from public, anon;
revoke all on function public.kf_platform_delete_payment(uuid) from public, anon;
grant execute on function public.kf_platform_record_payment(uuid, date, text, numeric, text) to authenticated;
grant execute on function public.kf_platform_set_billing(uuid, text, date) to authenticated;
grant execute on function public.kf_platform_delete_payment(uuid) to authenticated;

-- 8) El panel de la plataforma recibe también el cobro y los últimos pagos.
create or replace function public.kf_platform_boxes()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not public.kf_is_platform_admin() then raise exception 'KF_FORBIDDEN'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'name', t.data->>'name', 'slug', t.data->>'slug', 'createdAt', t.created_at,
      'country', t.data->'settings'->>'currency',
      'ownerEmail', (select u.email from public.tenant_users tu join auth.users u on u.id = tu.user_id
                      where tu.tenant_id = t.id and tu.role = 'admin' order by tu.created_at limit 1),
      'members', (select count(*) from public.records r where r.tenant_id = t.id and r.collection = 'users'
                   and r.data->>'role' = 'member' and coalesce(r.data->>'status','active') <> 'suspended'),
      'coaches', (select count(*) from public.records r where r.tenant_id = t.id and r.collection = 'users'
                   and r.data->>'role' = 'coach' and coalesce(r.data->>'status','active') <> 'suspended'),
      'locations', (select count(*) from public.records r where r.tenant_id = t.id and r.collection = 'locations'),
      'plan', p.plan, 'status', p.status, 'trialStartedAt', coalesce(p.trial_started_at, t.created_at),
      'trialEndsAt', p.trial_ends_at, 'notes', p.notes,
      'priceOverride', p.price_override, 'discountPct', p.discount_pct, 'discountNote', p.discount_note,
      'billingPeriod', coalesce(p.billing_period, 'monthly'), 'nextChargeOn', p.next_charge_on,
      'payments', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'paidOn', x.paid_on, 'amount', x.amount,
                       'period', x.period, 'plan', x.plan, 'coversUntil', x.covers_until, 'note', x.note) order by x.paid_on desc, x.created_at desc)
                     from (select * from public.tenant_payments tp where tp.tenant_id = t.id order by tp.paid_on desc, tp.created_at desc limit 12) x), '[]'::jsonb),
      'blocked', public.kf_plan_blocked(t.id)
    ) order by t.created_at desc)
    from public.tenants t left join public.tenant_plans p on p.tenant_id = t.id), '[]'::jsonb);
end $function$;

-- 9) Recordatorio de cobro: 5 días antes, aviso en la plataforma + mail a la plataforma y a la dueña.
create or replace function public.kf_charge_notices()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r record;
  v_count int := 0;
begin
  for r in
    select p.tenant_id, p.plan, p.billing_period, p.next_charge_on, t.data->>'name' as name,
           public.kf_plan_price(p.plan, p.billing_period, p.price_override, p.discount_pct) as amount
      from public.tenant_plans p join public.tenants t on t.id = p.tenant_id
     where p.status = 'active' and p.next_charge_on is not null
       and p.next_charge_on <= current_date + 5
       and p.charge_notice_for is distinct from p.next_charge_on
  loop
    insert into public.platform_alerts (tenant_id, kind, title, body)
    values (r.tenant_id, 'charge_due',
            format('Toca cobrar: %s', r.name),
            format('%s %s · %s € · el %s', initcap(coalesce(r.plan, 'pro')),
                   case when r.billing_period = 'annual' then 'anual' else 'mensual' end,
                   rtrim(rtrim(to_char(r.amount, 'FM999999990.00'), '0'), '.'),
                   to_char(r.next_charge_on, 'DD/MM/YYYY')));
    perform public.kf_email('charge_due', r.tenant_id::text);
    update public.tenant_plans set charge_notice_for = r.next_charge_on where tenant_id = r.tenant_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $function$;
revoke all on function public.kf_charge_notices() from public, anon, authenticated;

select cron.schedule('kinflow-aviso-cobro', '11 9 * * *', 'select public.kf_charge_notices()');
