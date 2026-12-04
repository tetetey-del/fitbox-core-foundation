/**
 * @file Cuotas por cobrar y recordatorios automáticos.
 * Una cuota está "por vencer" los 3 días antes, "vence hoy" el día del vencimiento y "vencida"
 * cuando pasó la fecha y no se renovó (la alumna no puede reservar hasta renovarla).
 * La clase de prueba, la clase suelta y los planes gratis no son cuotas: no generan recordatorios.
 * En los boxes reales los avisos los manda el servidor (kf_fee_notices, todos los días); en la demo, la app.
 */
import type { Membership, MembershipPlan, User } from "@/types";
import { membershipsRepo } from "@/lib/storage/repositories/memberships.repo";
import { membershipPlansRepo } from "@/lib/storage/repositories/membershipPlans.repo";
import { daysBetween, parseDateKey } from "@/lib/date";

/** Días antes del vencimiento en que se avisa. */
export const FEE_SOON_DAYS = 3;
/** Hasta cuántos días después de vencida sigue en "Cuotas por cobrar" (después se da por baja). */
export const FEE_OVERDUE_LIST_DAYS = 60;

export type FeeState = "soon" | "today" | "expired";

export interface FeeDue {
  userId: string;
  membership: Membership;
  plan: MembershipPlan;
  amount: number;
  endDate: string;
  /** Días que faltan (negativo: días que lleva vencida). */
  days: number;
  state: FeeState;
}

/** ¿Este plan es una cuota que se renueva? (no la clase de prueba, ni la suelta, ni uno gratis) */
export function isRecurringFee(plan: MembershipPlan | null | undefined): plan is MembershipPlan {
  if (!plan || plan.priceMonthly <= 0 || plan.oncePerMember) return false;
  if (plan.type === "credits" && (plan.creditsPerMonth ?? 0) <= 1) return false;
  return true;
}

/** La última membresía de la persona (la que manda para saber si debe la cuota). */
export function latestMembership(userId: string): Membership | null {
  const list = membershipsRepo.query({ userId }).filter((m) => m.status !== "cancelled" && m.status !== "pending");
  list.sort((a, b) => b.endDate.localeCompare(a.endDate) || b.createdAt.localeCompare(a.createdAt));
  return list[0] ?? null;
}

/** Cuota de la persona si está por vencer, vence hoy o está vencida; si no, null. */
export function getFeeDue(userId: string, today: Date = new Date()): FeeDue | null {
  const m = latestMembership(userId);
  if (!m) return null;
  const plan = membershipPlansRepo.getById(m.planId);
  if (!isRecurringFee(plan)) return null;
  const days = daysBetween(today, parseDateKey(m.endDate));
  const state: FeeState | null =
    days < 0 ? "expired" : days === 0 ? "today" : days <= FEE_SOON_DAYS ? "soon" : null;
  if (!state) return null;
  return {
    userId,
    membership: m,
    plan,
    amount: plan.priceMonthly,
    endDate: m.endDate,
    days,
    state,
  };
}

/** "05/12" */
export function shortDate(dateKey: string): string {
  const [, mm, dd] = dateKey.split("-");
  return `${dd}/${mm}`;
}

/** Cuotas por cobrar de las socias: primero las vencidas (las más atrasadas arriba), después las que vencen. */
export function listFeesDue(
  members: User[],
  today: Date = new Date(),
): (FeeDue & { user: User })[] {
  return members
    .filter((u) => u.role === "member")
    .map((u) => {
      const due = getFeeDue(u.id, today);
      return due ? { ...due, user: u } : null;
    })
    .filter((d): d is FeeDue & { user: User } => !!d && d.days >= -FEE_OVERDUE_LIST_DAYS)
    .sort((a, b) => a.days - b.days);
}
