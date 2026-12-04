/**
 * @file Turnos fijos: gimnasios que trabajan sin reservas (como antes: pagas tu cuota y vas
 * martes y jueves a las 19). El dueño le asigna a cada socio sus días y horarios junto con el plan;
 * el socio no reserva nada. En cada clase, los socios con turno fijo aparecen como asistentes
 * (lugares "fijos", no son reservas guardadas) y el coach les pasa asistencia.
 * Solo para los planes Pro y Business de Kinflow.
 */
import type { Booking, ClassSession, FixedSlot, Membership, Tenant } from "@/types";
import { classSessionsRepo } from "@/lib/storage/repositories/classSessions.repo";
import { classTemplatesRepo } from "@/lib/storage/repositories/classTemplates.repo";
import { membershipsRepo } from "@/lib/storage/repositories/memberships.repo";
import { checkinsRepo } from "@/lib/storage/repositories/checkins.repo";
import { tenantsRepo } from "@/lib/storage/repositories/tenants.repo";
import { sessionStore } from "@/lib/storage/session";
import { planAllows } from "@/lib/plans";
import { addDays, toDateKey } from "@/lib/date";
import { sessionLocationId } from "./locations.service";

export const WEEKDAY_LABEL = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];
export const WEEKDAY_SHORT = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** ¿El gimnasio trabaja con turnos fijos? (y su plan de Kinflow lo permite) */
export function isFixedMode(tenant?: Pick<Tenant, "settings" | "subscription"> | null): boolean {
  const t = tenant ?? currentTenant();
  return !!t && t.settings?.attendanceMode === "fixed" && planAllows(t as Tenant, "fixedSlots");
}

function currentTenant(): Tenant | null {
  const id = sessionStore.read()?.tenantId;
  return id ? tenantsRepo.getById(id) : null;
}

/** Día de la semana de una fecha "YYYY-MM-DD" (0 = lunes). */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return (new Date(y, m - 1, d).getDay() + 6) % 7;
}

export const slotKey = (s: FixedSlot) =>
  `${s.templateId}|${s.weekday}|${s.startTime}|${s.locationId ?? ""}`;

function sessionMatches(session: ClassSession, slot: FixedSlot): boolean {
  return (
    session.templateId === slot.templateId &&
    session.startTime === slot.startTime &&
    weekdayOf(session.date) === slot.weekday &&
    (!slot.locationId || sessionLocationId(session) === slot.locationId)
  );
}

function activeOn(m: Membership, date: string): boolean {
  return m.status === "active" && m.startDate <= date && m.endDate >= date;
}

/** Socios con turno fijo en esta clase, como "reservas" fijas (para listas, cupos y asistencia). */
export function fixedBookingsFor(session: ClassSession): Booking[] {
  if (session.status === "cancelled") return [];
  const out: Booking[] = [];
  for (const m of membershipsRepo.list()) {
    if (!m.fixedSlots?.length || !activeOn(m, session.date)) continue;
    if (m.fixedSlots.some((s) => sessionMatches(session, s))) {
      out.push({
        id: fixedBookingId(session.id, m.userId),
        tenantId: session.tenantId,
        sessionId: session.id,
        userId: m.userId,
        status: "confirmed",
        fixed: true,
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
      });
    }
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export const fixedBookingId = (sessionId: string, userId: string) => `fixed:${sessionId}:${userId}`;

/** Asistencia de un turno fijo (se guarda como un check-in normal). */
export function toggleFixedCheckIn(bookingId: string): boolean {
  const [, sessionId, userId] = bookingId.split(":");
  const existing = checkinsRepo.query({ bookingId })[0];
  if (existing) {
    checkinsRepo.remove(existing.id);
    return false;
  }
  const session = classSessionsRepo.getById(sessionId);
  if (!session) return false;
  checkinsRepo.create({
    tenantId: session.tenantId,
    bookingId,
    sessionId,
    userId,
    checkedInAt: new Date().toISOString(),
  });
  return true;
}

export interface WeeklySlot extends FixedSlot {
  key: string;
  templateName: string;
  color?: string;
  capacity: number;
  /** Cuántos socios ya tienen este turno (sin contar al que se está editando). */
  taken: number;
}

/**
 * Horarios semanales del gimnasio (sacados de las clases de las próximas 3 semanas),
 * con cuántos socios tiene cada uno. Para elegir los turnos fijos.
 */
export function weeklySlots(excludeUserId?: string): WeeklySlot[] {
  const from = toDateKey(new Date());
  const to = toDateKey(addDays(new Date(), 21));
  const map = new Map<string, WeeklySlot>();
  for (const s of classSessionsRepo.list()) {
    if (s.status === "cancelled" || s.date < from || s.date > to) continue;
    const slot: FixedSlot = {
      templateId: s.templateId,
      weekday: weekdayOf(s.date),
      startTime: s.startTime,
      locationId: s.locationId,
    };
    const key = slotKey(slot);
    const tpl = classTemplatesRepo.getById(s.templateId);
    const prev = map.get(key);
    map.set(key, {
      ...slot,
      key,
      templateName: tpl?.name ?? "Clase",
      color: tpl?.color,
      capacity: Math.max(prev?.capacity ?? 0, s.capacity),
      taken: 0,
    });
  }
  const today = toDateKey(new Date());
  for (const m of membershipsRepo.list()) {
    if (m.userId === excludeUserId || !m.fixedSlots?.length) continue;
    if (m.status !== "active" || m.endDate < today) continue;
    for (const fs of m.fixedSlots) {
      const w = map.get(slotKey(fs));
      if (w) w.taken++;
    }
  }
  return [...map.values()].sort(
    (a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime),
  );
}

export function setFixedSlots(membershipId: string, slots: FixedSlot[]): void {
  membershipsRepo.update(membershipId, { fixedSlots: slots });
}

/** "Mar y Jue · 19:00 Funcional" */
export function describeSlots(slots: FixedSlot[] | undefined): string[] {
  if (!slots?.length) return [];
  return [...slots]
    .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime))
    .map(
      (s) =>
        `${WEEKDAY_LABEL[s.weekday]} ${s.startTime} · ${classTemplatesRepo.getById(s.templateId)?.name ?? "Clase"}`,
    );
}

/** Próximas clases de un socio con turno fijo. */
export function nextFixedSessions(membership: Membership | null, limit = 3): ClassSession[] {
  if (!membership?.fixedSlots?.length) return [];
  const now = new Date();
  const today = toDateKey(now);
  const hhmm = now.toTimeString().slice(0, 5);
  return classSessionsRepo
    .list()
    .filter(
      (s) =>
        s.status !== "cancelled" && (s.date > today || (s.date === today && s.startTime > hhmm)),
    )
    .filter(
      (s) =>
        activeOn(membership, s.date) && membership.fixedSlots!.some((f) => sessionMatches(s, f)),
    )
    .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime))
    .slice(0, limit);
}
