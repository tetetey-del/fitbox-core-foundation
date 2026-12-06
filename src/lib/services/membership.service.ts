/**
 * @file Servicio de membresías y pagos.
 * Responsabilidad: asignar/renovar/cancelar planes, gestionar créditos por
 * ciclo y registrar pagos asociados. Todas las fechas se serializan como
 * date-keys YYYY-MM-DD en zona local (ver lib/date).
 */
import type { Membership, MembershipPlan, MembershipUiStatus, Payment, PaymentMethod } from "@/types";
import { membershipsRepo } from "@/lib/storage/repositories/memberships.repo";
import { membershipPlansRepo } from "@/lib/storage/repositories/membershipPlans.repo";
import { paymentsRepo } from "@/lib/storage/repositories/payments.repo";
import { sessionStore } from "@/lib/storage/session";
import { daysBetween, parseDateKey, toDateKey } from "@/lib/date";
import { planEndDate } from "@/lib/planDuration";

const EXPIRING_SOON_DAYS = 7;

function currentTenantId(): string | null {
  return sessionStore.read()?.tenantId ?? null;
}

export function getPlan(planId: string): MembershipPlan | null {
  return membershipPlansRepo.getById(planId);
}

export function getActiveMembership(userId: string): Membership | null {
  const today = toDateKey(new Date());
  const memberships = membershipsRepo.query({ userId });
  const active = memberships.find(
    (m) => m.status === "active" && m.startDate <= today && m.endDate >= today,
  );
  return active ?? null;
}

export function getMembershipStatus(userId: string): MembershipUiStatus {
  const m = getActiveMembership(userId);
  if (!m) {
    if (getPendingMembership(userId)) return "pending";
    // Podría existir una expirada
    const any = membershipsRepo.query({ userId }).find((x) => x.status !== "cancelled");
    return any ? "expired" : "none";
  }
  const days = daysBetween(new Date(), parseDateKey(m.endDate));
  if (days <= EXPIRING_SOON_DAYS) return "expiring_soon";
  return "active";
}

/** Plan asignado que todavía no se pagó (no corre hasta que se registra el pago). */
export function getPendingMembership(userId: string): Membership | null {
  const list = membershipsRepo.query({ userId, status: "pending" });
  list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return list[0] ?? null;
}

/** Plan ya cobrado que empieza más adelante (por ejemplo, pagó el viernes y empieza el lunes). */
export function getUpcomingMembership(userId: string): Membership | null {
  const today = toDateKey(new Date());
  const list = membershipsRepo.query({ userId, status: "active" }).filter((m) => m.startDate > today);
  list.sort((a, b) => a.startDate.localeCompare(b.startDate));
  return list[0] ?? null;
}

/** Vencimiento de un período del plan que empieza en `start`. */
export function periodEnd(plan: MembershipPlan, start: Date): Date {
  return planEndDate(plan, start);
}

export interface AssignResult {
  ok: boolean;
  membership?: Membership;
  reason?: string;
}

/**
 * ¿El socio ya tuvo alguna vez este plan? (para planes de una sola vez, como la clase de prueba)
 * Uno asignado por error y cancelado no cuenta como usado.
 */
export function hasUsedPlan(userId: string, planId: string): boolean {
  return membershipsRepo.query({ userId }).some((m) => m.planId === planId && m.status !== "cancelled");
}

/**
 * Asigna un plan. Con `pending: true` queda "Pendiente de pago": no corre ni deja reservar
 * hasta que se registra el pago (ver activateOrRenew).
 */
export function assignMembership(
  userId: string,
  planId: string,
  startDate: Date,
  opts: { pending?: boolean } = {},
): AssignResult {
  const tenantId = currentTenantId();
  if (!tenantId) return { ok: false, reason: "Sin sesión activa" };
  const plan = membershipPlansRepo.getById(planId);
  if (!plan) return { ok: false, reason: "Plan no encontrado" };
  if (plan.oncePerMember && hasUsedPlan(userId, planId)) {
    return { ok: false, reason: `"${plan.name}" solo se puede usar una vez por persona y este socio ya lo usó` };
  }

  // Un plan pendiente anterior que no se pagó se reemplaza por el nuevo.
  membershipsRepo
    .query({ userId, status: "pending" })
    .forEach((m) => membershipsRepo.update(m.id, { status: "cancelled" }));

  if (opts.pending && plan.priceMonthly > 0) {
    const key = toDateKey(startDate);
    const membership = membershipsRepo.create({
      tenantId,
      userId,
      planId,
      startDate: key,
      endDate: key,
      status: "pending",
    });
    return { ok: true, membership };
  }

  expireOthers(userId, toDateKey(startDate));
  const membership = membershipsRepo.create({
    tenantId,
    userId,
    planId,
    startDate: toDateKey(startDate),
    endDate: toDateKey(periodEnd(plan, startDate)),
    status: "active",
    creditsRemaining: plan.type === "credits" ? plan.creditsPerMonth : undefined,
  });
  return { ok: true, membership };
}

/** Cierra los planes activos anteriores de la persona (al empezar uno nuevo). */
function expireOthers(userId: string, startKey: string, keepId?: string) {
  const today = toDateKey(new Date());
  membershipsRepo
    .query({ userId, status: "active" })
    .filter((m) => m.id !== keepId)
    .forEach((m) =>
      membershipsRepo.update(m.id, {
        status: "expired",
        endDate: m.endDate < startKey ? m.endDate : startKey < today ? today : startKey,
      }),
    );
}

/**
 * Fecha propuesta para el período nuevo al registrar un pago:
 * - Pendiente de pago o cuota vencida → el día del pago.
 * - Paga antes de vencer → cuando termina el período actual (no pierde días).
 */
export function suggestedPeriodStart(m: Membership, paymentDate: string): string {
  if (m.status === "pending") return paymentDate;
  return m.endDate >= paymentDate ? m.endDate : paymentDate;
}

/**
 * Registrar el pago de la cuota: activa un plan pendiente o renueva uno activo/vencido.
 * El período nuevo empieza en `startKey` (editable por la dueña) y vence según el plan.
 */
export function activateOrRenew(membershipId: string, startKey: string): AssignResult {
  const m = membershipsRepo.getById(membershipId);
  if (!m) return { ok: false, reason: "Membresía no encontrada" };
  const plan = membershipPlansRepo.getById(m.planId);
  if (!plan) return { ok: false, reason: "Plan no encontrado" };
  const today = toDateKey(new Date());
  const endKey = toDateKey(periodEnd(plan, parseDateKey(startKey)));
  const credits = plan.type === "credits" ? plan.creditsPerMonth : undefined;

  // Paga por adelantado y el plan actual sigue corriendo: se alarga y se suman las clases.
  const stillRunning = m.status === "active" && m.startDate <= today && m.endDate >= today;
  if (stillRunning && startKey > today) {
    const updated = membershipsRepo.update(m.id, {
      endDate: endKey,
      creditsRemaining:
        credits !== undefined ? (m.creditsRemaining ?? 0) + credits : undefined,
    });
    return { ok: true, membership: updated ?? undefined };
  }

  expireOthers(m.userId, startKey, m.id);
  const updated = membershipsRepo.update(m.id, {
    status: "active",
    startDate: startKey,
    endDate: endKey,
    creditsRemaining: credits,
  });
  return { ok: true, membership: updated ?? undefined };
}

/** La membresía a la que corresponde cobrar la cuota: la pendiente, la activa o la última vencida. */
export function membershipToCharge(userId: string): Membership | null {
  const pending = getPendingMembership(userId);
  if (pending) return pending;
  const active = getActiveMembership(userId);
  if (active) return active;
  const list = membershipsRepo
    .query({ userId })
    .filter((m) => m.status !== "cancelled")
    .sort((a, b) => b.endDate.localeCompare(a.endDate));
  return list[0] ?? null;
}

export function cancelMembership(membershipId: string): boolean {
  const m = membershipsRepo.getById(membershipId);
  if (!m) return false;
  membershipsRepo.update(m.id, { status: "cancelled" });
  return true;
}

export interface CreditCheck {
  needsCredit: boolean;
  hasMembership: boolean;
  hasCredits: boolean;
  membership: Membership | null;
  plan: MembershipPlan | null;
}

export function inspectCredits(userId: string): CreditCheck {
  const membership = getActiveMembership(userId);
  const plan = membership ? membershipPlansRepo.getById(membership.planId) : null;
  const needsCredit = plan?.type === "credits";
  const hasCredits = needsCredit
    ? (membership?.creditsRemaining ?? 0) > 0
    : true;
  return {
    needsCredit,
    hasMembership: !!membership,
    hasCredits,
    membership,
    plan,
  };
}

export function consumeCredit(userId: string): boolean {
  const { needsCredit, membership } = inspectCredits(userId);
  if (!needsCredit || !membership) return true; // unlimited o sin plan: no-op
  const remaining = membership.creditsRemaining ?? 0;
  if (remaining <= 0) return false;
  membershipsRepo.update(membership.id, { creditsRemaining: remaining - 1 });
  return true;
}

export function refundCredit(userId: string): void {
  const { needsCredit, membership, plan } = inspectCredits(userId);
  if (!needsCredit || !membership || !plan) return;
  const cap = plan.creditsPerMonth ?? Infinity;
  const remaining = membership.creditsRemaining ?? 0;
  membershipsRepo.update(membership.id, {
    creditsRemaining: Math.min(cap, remaining + 1),
  });
}

/**
 * Ajuste manual de créditos desde administración (quitar o devolver clases).
 * Nunca deja los créditos por debajo de 0.
 */
export function adjustCredits(userId: string, delta: number): { ok: boolean; remaining?: number; reason?: string } {
  const { needsCredit, membership } = inspectCredits(userId);
  if (!membership) return { ok: false, reason: "El socio no tiene un plan activo" };
  if (!needsCredit) return { ok: false, reason: "El plan es ilimitado: no usa créditos" };
  const remaining = Math.max(0, (membership.creditsRemaining ?? 0) + delta);
  membershipsRepo.update(membership.id, { creditsRemaining: remaining });
  return { ok: true, remaining };
}

/**
 * Cambiar a mano las fechas de una membresía (solo la dueña): por ejemplo, si pagó el viernes y
 * empieza el lunes, si se registró el pago tarde o para alargarla por vacaciones.
 */
export function updateMembershipDates(
  membershipId: string,
  startDate: string,
  endDate: string,
): { ok: boolean; reason?: string } {
  const m = membershipsRepo.getById(membershipId);
  if (!m) return { ok: false, reason: "La membresía no existe" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return { ok: false, reason: "Revisa las fechas" };
  }
  if (endDate < startDate) return { ok: false, reason: "El vencimiento no puede ser antes del inicio" };
  membershipsRepo.update(membershipId, { startDate, endDate });
  return { ok: true };
}

// ---- Pagos ----

export function registerPayment(input: {
  userId: string;
  membershipId?: string;
  amount: number;
  date: string;
  method: PaymentMethod;
  notes?: string;
  undo?: Payment["undo"];
}): Payment | null {
  const tenantId = currentTenantId();
  if (!tenantId) return null;
  return paymentsRepo.create({ tenantId, ...input });
}

export function paymentsOf(userId: string): Payment[] {
  return paymentsRepo
    .query({ userId })
    .sort((a, b) => b.date.localeCompare(a.date));
}


/** true si el plan activo del socio incluye entreno personalizado (rutinas). */
export function hasPersonalTraining(userId: string): boolean {
  const m = getActiveMembership(userId);
  return !!(m && getPlan(m.planId)?.includesPrograms);
}

/** Cómo está un plan ahora (para guardarlo en el pago y poder deshacer la renovación). */
export function membershipSnapshot(membershipId: string): NonNullable<Payment["undo"]>["prev"] {
  const m = membershipsRepo.getById(membershipId);
  if (!m) return null;
  return { status: m.status, startDate: m.startDate, endDate: m.endDate, creditsRemaining: m.creditsRemaining };
}

/**
 * ¿Se puede deshacer lo que hizo este pago en el plan? Solo si es el último pago que tocó ese plan
 * (si después hubo otra renovación, deshacer este dejaría las fechas mal).
 */
export function canUndoPayment(p: Payment): boolean {
  if (!p.undo) return false;
  const m = membershipsRepo.getById(p.undo.membershipId);
  if (!m || m.status === "cancelled") return false;
  const later = paymentsRepo
    .query({ userId: p.userId })
    .some((o) => o.id !== p.id && o.undo?.membershipId === p.undo!.membershipId && o.createdAt > p.createdAt);
  return !later;
}

/** Elimina un pago cobrado por error. Con `undoPlan`, el plan vuelve a como estaba antes del pago. */
export function deletePayment(paymentId: string, opts: { undoPlan?: boolean } = {}): boolean {
  const p = paymentsRepo.getById(paymentId);
  if (!p) return false;
  if (opts.undoPlan && p.undo && canUndoPayment(p)) {
    const m = membershipsRepo.getById(p.undo.membershipId);
    if (m) {
      if (p.undo.prev) {
        membershipsRepo.update(m.id, p.undo.prev);
      } else {
        // El plan se activó con este pago: vuelve a quedar pendiente de pago.
        membershipsRepo.update(m.id, { status: "pending", endDate: m.startDate, creditsRemaining: undefined });
      }
    }
  }
  return paymentsRepo.remove(p.id);
}
