/**
 * @file Duración de los planes: en días, semanas o meses.
 * Los planes viejos solo tienen durationMonths y se siguen leyendo igual.
 */
import { addDays, addMonths } from "@/lib/date";
import { PLAN_DURATION_LABEL, type MembershipPlan, type PlanDurationUnit } from "@/types";

type PlanLike = Pick<MembershipPlan, "durationMonths" | "durationUnit" | "durationCount">;

export function planDuration(plan: PlanLike): { unit: PlanDurationUnit; count: number } {
  if (plan.durationUnit === "days" || plan.durationUnit === "weeks") {
    return { unit: plan.durationUnit, count: Math.max(1, plan.durationCount ?? 1) };
  }
  return { unit: "months", count: Math.max(1, plan.durationMonths ?? 1) };
}

/** Fecha de vencimiento de un plan que empieza en `start`. */
export function planEndDate(plan: PlanLike, start: Date): Date {
  const { unit, count } = planDuration(plan);
  if (unit === "days") return addDays(start, count);
  if (unit === "weeks") return addDays(start, count * 7);
  return addMonths(start, count);
}

/** "Mensual", "Trimestral", "15 días", "1 semana", "4 meses"… */
export function planDurationLabel(plan: PlanLike): string {
  const { unit, count } = planDuration(plan);
  if (unit === "days") return count === 1 ? "1 día" : `${count} días`;
  if (unit === "weeks") return count === 1 ? "1 semana" : `${count} semanas`;
  return PLAN_DURATION_LABEL[count] ?? `${count} meses`;
}

/** "15 días", "1 semana", "1 mes", "3 meses" (sin "Mensual"/"Anual"). */
export function planDurationPlain(plan: PlanLike): string {
  const { unit, count } = planDuration(plan);
  if (unit === "months") return count === 1 ? "1 mes" : `${count} meses`;
  return planDurationLabel(plan);
}

/** True si el plan dura más de un mes o menos (para mostrar la duración solo cuando importa). */
export function isNonMonthly(plan: PlanLike): boolean {
  const { unit, count } = planDuration(plan);
  return unit !== "months" || count !== 1;
}

/** Campos para guardar en el plan a partir de lo que eligió el dueño. */
export function durationFields(unit: PlanDurationUnit, count: number): Pick<MembershipPlan, "durationMonths" | "durationUnit" | "durationCount"> {
  const n = Math.max(1, Math.floor(count || 1));
  if (unit === "months") return { durationMonths: n, durationUnit: "months", durationCount: undefined };
  return { durationMonths: undefined, durationUnit: unit, durationCount: n };
}

/** Plan de "veces por semana": ilimitado en el mes, con un máximo de reservas por semana. */
export function isWeeklyPlan(plan: Pick<MembershipPlan, "type" | "maxBookingsPerWeek">): boolean {
  return plan.type === "unlimited" && (plan.maxBookingsPerWeek ?? 0) > 0;
}

/** "2 veces por semana", "Ilimitado" o "8 clases". */
export function planKindLabel(plan: Pick<MembershipPlan, "type" | "maxBookingsPerWeek" | "creditsPerMonth">): string {
  if (isWeeklyPlan(plan)) return `${plan.maxBookingsPerWeek} ${plan.maxBookingsPerWeek === 1 ? "vez" : "veces"} por semana`;
  if (plan.type === "unlimited") return "Ilimitado";
  return `${plan.creditsPerMonth ?? 0} ${plan.creditsPerMonth === 1 ? "clase" : "clases"}`;
}
