-- =========================================================
-- Kinflow · estructura de la base (Supabase / Postgres 17)
-- Estado aplicado el 27/10/2026 (migraciones: kinflow_core, kinflow_auth_functions,
-- kinflow_harden_functions, kinflow_member_own_user_upsert).
-- =========================================================

-- ---------- Tablas ----------
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tenant_users (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  app_user_id text not null,
  role text not null check (role in ('admin','coach','member')),
  status text not null default 'active',
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id),
  unique (tenant_id, app_user_id)
);
create index tenant_users_user_idx on public.tenant_users(user_id);

create table public.records (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  collection text not null,
  id text not null,
  user_id text,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, collection, id)
);
create index records_user_idx on public.records(tenant_id, collection, user_id);

alter table public.tenants enable row level security;
alter table public.tenant_users enable row level security;
alter table public.records enable row level security;

-- ---------- Helpers de permisos ----------
create or replace function public.kf_role(t uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.tenant_users
  where tenant_id = t and user_id = auth.uid() and status <> 'suspended'
$$;

create or replace function public.kf_is_staff(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.kf_role(t) in ('admin','coach'), false)
$$;

create or replace function public.kf_app_user(t uuid) returns text
language sql stable security definer set search_path = public as $$
  select app_user_id from public.tenant_users
  where tenant_id = t and user_id = auth.uid() and status <> 'suspended'
$$;

create or replace function public.kf_member_readable(c text) returns boolean
language sql immutable set search_path = public as $$
  select c = any (array[
    'class_templates','class_sessions','membership_plans','posts','wods','products',
    'challenges','programs','program_sessions','exercises',
    'bookings','checkins','personal_records','challenge_participants'
  ])
$$;

create or replace function public.kf_member_writable(c text) returns boolean
language sql immutable set search_path = public as $$
  select c = any (array[
    'users','personal_records','body_metrics','orders','notifications',
    'program_assignments','program_progress','challenge_participants'
  ])
$$;

-- ---------- Políticas RLS ----------
create policy tenants_select on public.tenants for select to authenticated
  using (public.kf_role(id) is not null);
create policy tenants_update on public.tenants for update to authenticated
  using (public.kf_role(id) = 'admin') with check (public.kf_role(id) = 'admin');

create policy tenant_users_select on public.tenant_users for select to authenticated
  using (user_id = auth.uid() or public.kf_is_staff(tenant_id));

create policy records_select on public.records for select to authenticated
  using (public.kf_is_staff(tenant_id)
    or (public.kf_role(tenant_id) = 'member'
        and (public.kf_member_readable(collection) or user_id = public.kf_app_user(tenant_id))));
create policy records_insert on public.records for insert to authenticated
  with check (public.kf_is_staff(tenant_id)
    or (public.kf_role(tenant_id) = 'member' and public.kf_member_writable(collection)
        and user_id = public.kf_app_user(tenant_id)));
create policy records_update on public.records for update to authenticated
  using (public.kf_is_staff(tenant_id)
    or (public.kf_role(tenant_id) = 'member' and public.kf_member_writable(collection)
        and user_id = public.kf_app_user(tenant_id)))
  with check (public.kf_is_staff(tenant_id)
    or (public.kf_role(tenant_id) = 'member' and public.kf_member_writable(collection)
        and user_id = public.kf_app_user(tenant_id)));
create policy records_delete on public.records for delete to authenticated
  using (public.kf_is_staff(tenant_id)
    or (public.kf_role(tenant_id) = 'member'
        and collection = any (array['personal_records','body_metrics','program_progress'])
        and user_id = public.kf_app_user(tenant_id)));

-- ---------- Triggers ----------
create or replace function public.kf_records_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := case when new.collection = 'users' then new.id else new.data->>'userId' end;
  new.updated_at := now();
  if tg_op = 'UPDATE' and new.collection = 'users' and not public.kf_is_staff(new.tenant_id) then
    new.data := new.data
      || jsonb_build_object('role', old.data->'role', 'status', old.data->'status', 'email', old.data->'email');
  end if;
  if new.collection = 'users' then
    new.data := new.data - 'passwordHash';
  end if;
  return new;
end $$;
create trigger records_before before insert or update on public.records
  for each row execute function public.kf_records_before();

create or replace function public.kf_records_users_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.collection = 'users' then
    update public.tenant_users
       set role = coalesce(new.data->>'role', role), status = coalesce(new.data->>'status', status)
     where tenant_id = new.tenant_id and app_user_id = new.id
       and (new.data->>'role') in ('admin','coach','member');
  end if;
  return new;
end $$;
create trigger records_users_after after insert or update on public.records
  for each row execute function public.kf_records_users_after();

create or replace function public.kf_touch() returns trigger
language plpgsql set search_path = public as $$ begin new.updated_at := now(); return new; end $$;
create trigger tenants_touch before update on public.tenants
  for each row execute function public.kf_touch();

-- ---------- Funciones que usa la app ----------
create or replace function public.kf_my_tenants()
returns table (tenant_id uuid, role text, app_user_id text, status text, tenant_name text)
language sql stable security definer set search_path = public as $$
  select tu.tenant_id, tu.role, tu.app_user_id, tu.status, t.data->>'name'
  from public.tenant_users tu join public.tenants t on t.id = tu.tenant_id
  where tu.user_id = auth.uid()
  order by tu.created_at
$$;

create or replace function public.kf_directory(t uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.kf_role(t) is null then '[]'::jsonb else coalesce(jsonb_agg(
    jsonb_build_object(
      'id', r.id, 'tenantId', t::text, 'name', r.data->'name', 'avatar', r.data->'avatar',
      'role', r.data->'role', 'status', r.data->'status',
      'createdAt', r.data->'createdAt', 'updatedAt', r.data->'updatedAt', 'email', ''
    )), '[]'::jsonb) end
  from public.records r where r.tenant_id = t and r.collection = 'users'
$$;

create or replace function public.kf_get_invitation(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'tenantId', r.tenant_id, 'tenantName', t.data->>'name', 'tenantLogo', t.data->>'logo',
    'brandColor', t.data->>'brandColor', 'role', r.data->>'role', 'email', r.data->>'email',
    'expiresAt', r.data->>'expiresAt',
    'status', case
      when r.data->>'status' <> 'pending' then r.data->>'status'
      when (r.data->>'expiresAt')::timestamptz < now() then 'expired'
      else 'pending' end)
  from public.records r join public.tenants t on t.id = r.tenant_id
  where r.collection = 'invitations' and upper(r.data->>'code') = upper(trim(p_code))
  limit 1
$$;

-- kf_handle_new_user(): ver la migración kinflow_auth_functions (crea el box o une
-- a la persona al box de la invitación, con su plan) y el trigger:
-- create trigger kf_on_auth_user_created after insert on auth.users
--   for each row execute function public.kf_handle_new_user();

-- ---------- Permisos de ejecución ----------
revoke execute on function public.kf_records_before(), public.kf_records_users_after(),
  public.kf_handle_new_user() from public, anon, authenticated;
revoke execute on function public.kf_role(uuid), public.kf_is_staff(uuid), public.kf_app_user(uuid),
  public.kf_my_tenants(), public.kf_directory(uuid), public.kf_get_invitation(text) from public, anon;
grant execute on function public.kf_role(uuid), public.kf_is_staff(uuid), public.kf_app_user(uuid),
  public.kf_my_tenants(), public.kf_directory(uuid) to authenticated;
grant execute on function public.kf_get_invitation(text) to anon, authenticated;

-- =========================================================
-- Etapa 2 (28/10/2026): reservas en el servidor y tienda
-- Migraciones: kinflow_bookings_rpc, kinflow_orders_stock, kinflow_orders_stock_only_new,
-- kinflow_program_progress_owner.
-- =========================================================
-- kf_tenant_tz(t)            zona horaria del box (settings.timezone, por defecto Europe/Madrid)
-- kf_session_start(t, s)     inicio real de una clase según esa zona
-- kf_active_membership(t,u)  membresía activa hoy y su plan
-- kf_book_session(t, session, user?)  reserva (socio: a sí mismo, con créditos; staff: a cualquiera, sin créditos).
--     Reglas: clase existente y no cancelada, que no haya empezado, sin reserva previa, una por actividad y día,
--     membresía activa y créditos; con cupo → confirmada (descuenta 1 crédito), sin cupo → lista de espera.
--     Bloqueo por clase (pg_advisory_xact_lock) para no pasarse del cupo.
-- kf_cancel_booking(t, booking)  cancela (socio: solo las suyas y antes de que empiece la clase).
--     Si es tarde (menos que settings.cancellationWindowHours, 1 h por defecto) no devuelve el crédito.
--     Borra el check-in, pasa a confirmado al primero de la lista de espera con créditos (y le avisa) y renumera.
-- kf_orders_before_insert    pedido nuevo de un socio: precio real, total, estado "pendiente" y descuento de stock.
-- records_update: un socio no puede modificar pedidos (solo crearlos).
-- kf_records_before: el dueño de program_progress es el socio de la asignación (program_assignments.userId).
-- 28/10/2026 (kinflow_bookings_admin_only, kinflow_coach_no_bookings_write):
-- apuntar o quitar a otras personas de una clase es solo del admin (dueño). Los coaches
-- no escriben reservas directamente (kf_staff_can_write); sí marcan asistencia, clases, WODs, etc.
-- 28/10/2026 (kinflow_waitlist_added_by_admin, kinflow_waitlist_notice_date): las reservas que el dueño
-- hace para otra persona llevan addedByStaff=true; al liberarse un lugar, esas entran aunque no tengan
-- plan ni créditos. El aviso de promoción muestra la fecha como DD/MM.
-- 28/10/2026 (kinflow_credits_always_required): todos necesitan plan y créditos para reservar,
-- también cuando el dueño anota a alguien (se le descuenta 1 crédito). La lista de espera también
-- exige créditos a todos. (Se deja sin efecto la excepción addedByStaff.)

-- =========================================================
-- 28/10/2026 · Lista de espera con confirmación (migraciones kinflow_offers_*)
-- =========================================================
-- Al liberarse un lugar (cancelación) se OFRECE al primero de la lista de espera con plan y créditos:
-- booking.status = 'offered', offerExpiresAt = ahora + 10 min (o el inicio de la clase si es antes).
-- El lugar ofrecido cuenta como ocupado. Todavía no se descuenta el crédito.
--   kf_offer_next(t, session)        ofrece los lugares libres y avisa ("¡Se liberó un lugar!")
--   kf_respond_offer(t, booking, ok) el socio confirma (se descuenta 1 crédito) o rechaza (pasa al siguiente)
--   kf_expire_offers(t) / kf_expire_all_offers()  vencen las ofertas sin respuesta (aviso "Se venció el plazo")
--   pg_cron 'kinflow-vencer-ofertas' corre kf_expire_all_offers() cada minuto.
-- kf_cancel_booking y kf_book_session vencen las ofertas viejas antes de actuar.
-- Helpers: kf_notify, kf_session_label, kf_renumber_waitlist.

-- =========================================================
-- 28/10/2026 · Notificaciones push (migración kinflow_push_notifications + función kf-push)
-- =========================================================
-- public.push_subscriptions(endpoint pk, user_id, tenant_id, app_user_id, p256dh, auth): cada persona
--   maneja solo las suyas (RLS). Se borran al cerrar sesión en ese dispositivo.
-- Vault: kf_vapid_public, kf_vapid_private, kf_push_secret (las claves no están en el repo).
-- kf_vapid_public_key(): clave pública para suscribirse (anon/authenticated).
-- kf_push_config(): claves y secreto, solo service_role (la usa la función kf-push).
-- Trigger records_notifications_push: al crear un aviso de tipo waitlist_offer, waitlist_offer_expired,
--   waitlist_promoted, session_cancelled u order_ready, si la persona tiene suscripciones, llama por pg_net
--   a la Edge Function kf-push (verify_jwt=false; se valida con kf_push_secret), que envía el push con web-push
--   y borra suscripciones vencidas (404/410).

-- =========================================================
-- 28/10/2026 · Marca de cada box en la app (migración kinflow_box_branding + función kf-manifest)
-- =========================================================
-- Storage bucket público 'box-icons' (solo PNG, 1 MB): <tenant_id>/icon-180.png, icon-192.png, icon-512.png.
--   Solo el admin del box puede subir/cambiar/borrar en su carpeta. tenants.data.appIcon guarda sus URLs.
-- Índice único tenants_slug_unique sobre lower(data->>'slug'): cada box tiene su dirección /b/<slug>.
-- kf_box_public(slug): nombre, dirección, color e íconos (anon). kf_slug_available(slug, tenant) (authenticated).
-- kf_get_invitation también devuelve slug y appIcon.
-- Edge Function kf-manifest?box=<slug>&o=<origen>: manifest con nombre e íconos del box (Android).
-- kf-push manda el ícono del box en la notificación.

-- ---------- Notas de los coaches (28/10) ----------
-- Colección coach_notes ({memberId, authorId, exerciseId?, text}). kf_records_before pone
-- user_id = null para coach_notes: así el socio nunca la puede leer (no está en
-- kf_member_readable y no es "suya"), aunque la nota sea sobre él. Solo el staff la ve y edita.
--   when new.collection = 'coach_notes' then null

-- ---------- Ciclo de programación (28/10) ----------
-- Colección wod_cycles ({name, weeks, startDate, active, days{"semana-día": {title, blocks}}}).
-- Solo staff (no está en kf_member_readable). La app del staff pone los WODs de las próximas
-- 4 semanas en `wods` con cycleId e id fijo "cyc-<ciclo>-<fecha>"; los socios ven esos WODs
-- como cualquier otro. Editar un día a mano le quita el cycleId.

-- ---------- Sincronización liviana (28/10) ----------
-- Índice records_updated_idx (tenant_id, updated_at).
-- Tabla deleted_records (tenant_id, collection, id, user_id, deleted_at) llenada por el trigger
-- records_deleted (after delete on records); RLS de lectura igual que records. pg_cron
-- 'kinflow-limpiar-borrados' borra lo de más de 30 días (todos los días 03:17).
-- kf_pull(t, since) (security invoker, respeta RLS):
--   since null → bajada completa sin lo viejo: class_sessions y wods de hace más de 60 días
--   (180 para el staff), reservas de esas clases (salvo las propias), check-ins de otros en
--   esas clases (los propios y los del staff se bajan todos) y avisos de más de 90 días.
--   since fecha → solo lo que cambió después (updated_at > since).
-- La app baja todo al entrar y cada 15 minutos; cada 30 segundos solo los cambios y borrados.

-- ---------- Reservas: límite de días y coaches (migración kinflow_booking_window, 03/11/2026) ----------
-- kf_book_session: tenants.data.settings.bookingWindowDays = X → el socio (y el coach para sí mismo)
--   solo reserva clases de hoy a hoy + (X - 1), días de calendario en la zona del box. 0/vacío = sin límite.
--   El dueño apunta a cualquiera en cualquier fecha; el coach puede apuntar a otros solo en clases de hoy.

-- ---------- Planes de Kinflow (migraciones kinflow_plans, kinflow_plans_block_booking, kinflow_invitation_plan_limit, 03/11/2026) ----------
-- tenant_plans(tenant_id, plan starter|pro|business, status trial|active|blocked, trial_ends_at, notes):
--   cada box nuevo arranca con 14 días de Pro (trigger tenants_plan_default). Solo lectura para el box (RLS).
-- platform_admins(email): quién ve el panel /plataforma (kf_platform_boxes, kf_platform_set_plan).
-- kf_plan_blocked(t): solo bloqueado a mano (status 'blocked') → kf_book_session no deja reservar.
-- Que termine la prueba no bloquea (cambio 2026-12-11): la plataforma pausa a mano.
-- records_plan_limits: Starter máx. 50 socios, 1 coach y 1 admin; Pro máx. 150 socios (fuera de la prueba) (KF_LIMIT_*).
-- kf_get_invitation devuelve status 'full' si el box llegó al límite de su plan.

-- ---------- Sedes (migración kinflow_locations, 03/11/2026) ----------
-- Colección 'locations' en records (los socios la pueden leer). class_sessions.data.locationId y
-- users.data.profile.locationId (sede principal). Vacío = la sede principal (la primera creada).
-- records_location_limit: Starter 1 sede, Pro 2, Business sin límite (KF_LIMIT_LOCATIONS).

-- ---------- Plataforma: precio, descuento y avisos (migración kinflow_platform_pricing_and_alerts, 03/11/2026) ----------
-- tenant_plans: price_override, discount_pct, discount_note (solo la plataforma: los boxes solo pueden leer
--   plan, status, trial_ends_at) y trial_started_at.
-- kf_notify_platform(): al crear un box (kf_handle_new_user) deja una notificación 'platform_new_box' a cada
--   admin de la plataforma en su box (campanita + push si lo activó).
-- (migración kinflow_platform_alerts_table) Cambio: los avisos de box nuevo ya NO van a la campanita de un box.
-- Van a la tabla platform_alerts (solo la plataforma la lee) y se ven en /plataforma → Avisos.

-- ---------- Emails con Resend (migración kinflow_emails, 03/11/2026) ----------
-- Edge Function kf-email (secreto RESEND_API_KEY en Supabase; remitente hola@kinflow.es, y onboarding@resend.dev
--   mientras el dominio no esté verificado). La llama kf_email(kind, id) con pg_net:
--   new_box (trigger platform_alerts_email → mail a hola.kinflow@gmail.com),
--   invitation (trigger records_invitation_email, invitaciones con email),
--   trial_ending (pg_cron 'kinflow-aviso-fin-prueba' 09:07 UTC → kf_trial_notices(): 5 días antes, una vez).

-- ---------- Recordatorio de cuotas (migraciones kinflow_fee_reminders, kinflow_book_expired_fee_message, 03/12/2026) ----------
-- kf_fee_notices(): a cada socia con cuota (no clase de prueba, ni suelta, ni gratis) le deja un aviso
--   3 días antes ('Tu cuota vence pronto'), el día ('vence hoy') y vencida ('está vencida', hasta 30 días),
--   una vez cada uno (dedupeKey fee:<membresía>:<fin>:<momento>), tipo membership_expiring / membership_expired,
--   linkTo /membresia. Cada aviso dispara push (kf_notifications_push incluye esos tipos) y email (kf_email('fee')).
--   pg_cron 'kinflow-recordatorio-cuotas' 08:13 UTC (09:13 Madrid en invierno). Salta boxes bloqueados.
-- kf_money(importe, moneda): "55 €", "12,50 €", "$ 34.000".
-- kf_expired_fee_end(t, user): fin de la última cuota de la persona.
-- kf_book_session: sin membresía vigente y con la cuota vencida → "Tu cuota venció el DD/MM. Renuévala en el gimnasio…".
-- Edge Function kf-email v4: tipo 'fee' (logo y color del box, botón "Ver mi cuota").
-- En la demo los avisos los genera la app (scanExpiringMembershipsForTenant); en boxes reales, solo el servidor.

-- (migración kinflow_invitation_member_link, 04/12/2026) Invitación con memberId: al aceptarla se usa esa ficha
--   aunque no tenga email. data.sendEmail = false → no se manda el mail de invitación.

-- ---------- Turnos fijos (migración kinflow_fixed_slots_no_member_booking, 04/12/2026) ----------
-- tenants.data.settings.attendanceMode = 'fixed' (todos los planes): los socios no reservan.
-- memberships.data.fixedSlots = [{templateId, weekday (0=lunes), startTime, locationId?}]; plan.timesPerWeek.
-- kf_book_session rechaza reservas de socios en ese modo. La asistencia se guarda en checkins con
-- bookingId 'fixed:<sessionId>:<userId>'.

-- ---------- Días cerrados / festivos (migración kinflow_closed_days, 04/12/2026) ----------
-- Colección 'closed_days' ({date, reason}); los socios la leen. Cerrar un día cancela sus clases desde la app
-- (avisa y devuelve créditos), "Generar sesiones" lo saltea y kf_book_session no deja reservar ese día.

-- (2026-12-17, migración kinflow_cobros_y_pago_anual) Cobros de la plataforma:
--   tenant_plans.billing_period ('monthly' | 'annual'), next_charge_on, charge_notice_for.
--   tenant_payments: historial de pagos (solo la plataforma). kf_platform_record_payment registra un pago,
--   pasa el box a 'active' y corre el próximo cobro un mes o un año. kf_platform_set_billing lo cambia a mano.
--   kf_plan_price / kf_plan_charge: precio de lista (anual = 12 meses −20 %, igual que src/lib/plans.ts).
--   pg_cron kinflow-aviso-cobro (9:11 UTC) → kf_charge_notices(): 5 días antes del cobro, aviso en
--   platform_alerts (kind 'charge_due') + mail kf-email 'charge_due' a la dueña y a la plataforma.
--   platform_alerts.kind: solo 'new_box' dispara los mails de bienvenida.
-- (2026-12-17, migración kinflow_datos_de_pago) platform_settings (una fila): titular, IBAN, Bizum y nota para
--   que los boxes paguen. La carga la plataforma (kf_platform_set_payment_info); la dueña la lee con
--   kf_payment_info(t); kf-email la incluye en los mails charge_due y trial_ending.
-- (2026-12-18, migración kinflow_aviso_prueba_terminada) pg_cron kinflow-prueba-terminada (cada hora, :23) →
--   kf_trial_ended_notices(): el día que termina la prueba, mail kf-email 'trial_ended' a la dueña + notificación
--   'trial_ended' (campanita y móvil). Una vez por prueba (tenant_plans.trial_ended_notice_at; se reinicia si
--   la plataforma cambia la fecha de fin de prueba).
