-- Fix: la app (dueña y socios) lee del plan solo algunas columnas (permiso por columna).
-- Las dos columnas nuevas de cobro no tenían permiso de lectura y la consulta del plan daba error 403.
grant select (billing_period, next_charge_on) on public.tenant_plans to authenticated;
