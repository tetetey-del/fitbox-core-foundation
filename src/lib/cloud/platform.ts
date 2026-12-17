/**
 * @file Panel de la plataforma (solo Celeste): ver todos los boxes reales y
 * cambiarles el plan. Todo lo controla Supabase (kf_platform_*).
 */
import { useEffect, useState } from "react";
import type { BillingPeriod, PlanId, SubscriptionStatus } from "@/types";
import { ANNUAL_DISCOUNT } from "@/lib/plans";
import { sb } from "./client";

export interface PlatformBox {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  country?: string | null;
  ownerEmail?: string | null;
  members: number;
  coaches: number;
  locations: number;
  plan: PlanId | null;
  status: SubscriptionStatus | null;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  notes: string | null;
  /** Lo que paga este box por mes, si no es el precio de lista (solo lo ve la plataforma). */
  priceOverride: number | null;
  discountPct: number | null;
  discountNote: string | null;
  /** Cómo paga: por mes o por año. */
  billingPeriod: BillingPeriod;
  /** Próximo cobro (YYYY-MM-DD). */
  nextChargeOn: string | null;
  /** Últimos pagos registrados (más nuevo primero). */
  payments: PlatformPayment[];
  blocked: boolean;
}

export interface PlatformPayment {
  id: string;
  paidOn: string;
  amount: number | null;
  period: BillingPeriod;
  plan: PlanId | null;
  coversUntil: string | null;
  note: string | null;
}

let cached: boolean | null = null;

export async function isPlatformAdmin(): Promise<boolean> {
  if (cached !== null) return cached;
  try {
    const { data: s } = await sb().auth.getSession();
    if (!s.session) return false;
    const { data, error } = await sb().rpc("kf_is_platform_admin");
    cached = !error && data === true;
  } catch {
    cached = false;
  }
  return cached;
}

/** true si la persona conectada es administradora de la plataforma. */
export function usePlatformAdmin(enabled: boolean): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    isPlatformAdmin().then((v) => alive && setOk(v));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return ok;
}

export async function listPlatformBoxes(): Promise<PlatformBox[]> {
  const { data, error } = await sb().rpc("kf_platform_boxes");
  if (error) throw new Error(error.message.includes("KF_FORBIDDEN") ? "No tienes acceso al panel de la plataforma." : "No se pudo conectar.");
  return (data ?? []) as PlatformBox[];
}

export async function setBoxPlan(input: {
  tenantId: string;
  plan: PlanId;
  status: SubscriptionStatus;
  trialEndsAt: string | null;
  notes: string | null;
  priceOverride: number | null;
  discountPct: number | null;
  discountNote: string | null;
}): Promise<void> {
  const { error } = await sb().rpc("kf_platform_set_plan", {
    t: input.tenantId,
    p_plan: input.plan,
    p_status: input.status,
    p_trial_ends_at: input.trialEndsAt,
    p_notes: input.notes,
    p_price_override: input.priceOverride,
    p_discount_pct: input.discountPct,
    p_discount_note: input.discountNote,
  });
  if (error) throw new Error("No se pudo guardar.");
}

/** Registra un pago: el box pasa a activo y el próximo cobro se corre un mes o un año. Devuelve la nueva fecha. */
export async function recordPayment(input: {
  tenantId: string;
  paidOn: string;
  period: BillingPeriod;
  amount: number | null;
  note: string | null;
}): Promise<string | null> {
  const { data, error } = await sb().rpc("kf_platform_record_payment", {
    t: input.tenantId,
    p_paid_on: input.paidOn,
    p_period: input.period,
    p_amount: input.amount,
    p_note: input.note,
  });
  if (error) throw new Error("No se pudo registrar el pago.");
  return (data as { nextChargeOn?: string } | null)?.nextChargeOn ?? null;
}

/** Cambia a mano cómo paga y la fecha del próximo cobro. */
export async function setBoxBilling(tenantId: string, period: BillingPeriod, nextChargeOn: string | null): Promise<void> {
  const { error } = await sb().rpc("kf_platform_set_billing", { t: tenantId, p_period: period, p_next_charge_on: nextChargeOn });
  if (error) throw new Error("No se pudo guardar el cobro.");
}

/** Borra un pago cargado por error (la fecha del próximo cobro no cambia). */
export async function deletePayment(paymentId: string): Promise<void> {
  const { error } = await sb().rpc("kf_platform_delete_payment", { p_id: paymentId });
  if (error) throw new Error("No se pudo borrar el pago.");
}

/**
 * Lo que paga un box por cada cobro: mes, o año (12 meses con el descuento anual).
 * El precio propio es por mes; el descuento se aplica al final.
 */
export function periodCharge(listMonthly: number, priceOverride: number | null, discountPct: number | null, period: BillingPeriod): number {
  const monthly = priceOverride ?? listMonthly;
  const base = period === "annual" ? Math.round(monthly * 12 * (1 - ANNUAL_DISCOUNT)) : monthly;
  const pct = Math.min(100, Math.max(0, discountPct ?? 0));
  return Math.round(base * (1 - pct / 100) * 100) / 100;
}

/** Lo que paga un box por mes: precio propio o el de lista, menos el descuento. */
export function monthlyCharge(listPrice: number, priceOverride: number | null, discountPct: number | null): number {
  const base = priceOverride ?? listPrice;
  const pct = Math.min(100, Math.max(0, discountPct ?? 0));
  return Math.round(base * (1 - pct / 100) * 100) / 100;
}

export interface PlatformAlert {
  id: string;
  tenant_id: string | null;
  title: string;
  body: string | null;
  created_at: string;
  read_at: string | null;
}

/** Avisos de la plataforma (por ejemplo, "Nuevo box en Kinflow"). Solo para la plataforma. */
export async function listPlatformAlerts(): Promise<PlatformAlert[]> {
  const { data, error } = await sb()
    .from("platform_alerts")
    .select("id,tenant_id,title,body,created_at,read_at")
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) return [];
  return (data ?? []) as PlatformAlert[];
}

export async function markPlatformAlertsRead(): Promise<void> {
  await sb().from("platform_alerts").update({ read_at: new Date().toISOString() }).is("read_at", null);
}

/** Datos para que los boxes le paguen a la plataforma (transferencia / Bizum). */
export interface PaymentInfo {
  holder: string | null;
  iban: string | null;
  bizum: string | null;
  note: string | null;
}

export function hasPaymentInfo(p: PaymentInfo | null | undefined): p is PaymentInfo {
  return !!p && !!(p.iban || p.bizum || p.note);
}

/** La plataforma lee sus datos de pago. */
export async function getPlatformPaymentInfo(): Promise<PaymentInfo> {
  const { data } = await sb().from("platform_settings").select("pay_holder,pay_iban,pay_bizum,pay_note").eq("id", 1).maybeSingle();
  return { holder: data?.pay_holder ?? null, iban: data?.pay_iban ?? null, bizum: data?.pay_bizum ?? null, note: data?.pay_note ?? null };
}

/** La plataforma guarda sus datos de pago. */
export async function savePlatformPaymentInfo(p: PaymentInfo): Promise<void> {
  const { error } = await sb().rpc("kf_platform_set_payment_info", {
    p_holder: p.holder,
    p_iban: p.iban,
    p_bizum: p.bizum,
    p_note: p.note,
  });
  if (error) throw new Error("No se pudieron guardar los datos de pago.");
}

/** La dueña de un box lee los datos para pagarle a Kinflow. */
export async function getPaymentInfoForBox(tenantId: string): Promise<PaymentInfo | null> {
  const { data, error } = await sb().rpc("kf_payment_info", { t: tenantId });
  if (error || !data) return null;
  return data as PaymentInfo;
}
