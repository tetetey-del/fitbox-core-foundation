/**
 * @file Días cerrados / festivos. Cerrar un día cancela todas sus clases (avisa y devuelve
 * créditos a los anotados; en turnos fijos avisa a quienes tenían turno), lo bloquea para que
 * "Generar sesiones" no vuelva a crear clases ahí y lo muestra como cerrado en el calendario.
 */
import type { ClassSession, ClosedDay } from "@/types";
import { classTemplatesRepo } from "@/lib/storage/repositories/classTemplates.repo";
import { closedDaysRepo } from "@/lib/storage/repositories/closedDays.repo";
import { classSessionsRepo } from "@/lib/storage/repositories/classSessions.repo";
import { postsRepo } from "@/lib/storage/repositories/posts.repo";
import { sessionStore } from "@/lib/storage/session";
import { addDays, formatLongDay, parseDateKey, toDateKey } from "@/lib/date";
import { cancelSession } from "./booking.service";
import { fixedBookingsFor, isFixedMode } from "./fixedSlots.service";
import { notify } from "./notifications.service";
import { currentTerms } from "@/lib/placeTerms";

export function listClosedDays(fromKey?: string): ClosedDay[] {
  return closedDaysRepo
    .list()
    .filter((d) => !fromKey || d.date >= fromKey)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function closedDayOn(date: string): ClosedDay | undefined {
  return closedDaysRepo.list().find((d) => d.date === date);
}

export function isClosedDay(date: string): boolean {
  return !!closedDayOn(date);
}

/** Fechas entre dos días (incluidos). */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let d = parseDateKey(from);
  const end = parseDateKey(to < from ? from : to);
  while (d <= end && out.length < 62) {
    out.push(toDateKey(d));
    d = addDays(d, 1);
  }
  return out;
}

/**
 * Cierra uno o varios días: cancela sus clases y deja el día bloqueado.
 * Devuelve cuántas clases se cancelaron.
 */
export function closeDays(
  dates: string[],
  opts: { reason?: string; postToFeed?: boolean; authorId?: string },
): { days: number; cancelled: number } {
  const tenantId = sessionStore.read()?.tenantId;
  if (!tenantId || dates.length === 0) return { days: 0, cancelled: 0 };
  const reason = opts.reason?.trim() || undefined;
  const fixed = isFixedMode();
  let cancelled = 0;
  let days = 0;
  for (const date of dates) {
    if (!isClosedDay(date)) {
      closedDaysRepo.create({ tenantId, date, reason });
      days++;
    }
    for (const s of classSessionsRepo.list()) {
      if (s.date !== date || s.status === "cancelled") continue;
      // Turnos fijos: no hay reservas que cancelar, pero se avisa a quien tenía turno.
      if (fixed) {
        for (const b of fixedBookingsFor(s)) {
          notify({
            tenantId,
            userId: b.userId,
            type: "session_cancelled",
            title: `${currentTerms().Place} cerrado`,
            body: `${formatLongDay(date)}${reason ? ` · ${reason}` : ""}: no hay clases.`,
            linkTo: "/membresia",
            dedupeKey: `closed:${date}:${b.userId}`,
          });
        }
      }
      cancelSession(s.id);
      cancelled++;
    }
  }
  if (opts.postToFeed && opts.authorId) {
    const sorted = [...dates].sort();
    const when =
      sorted.length === 1
        ? formatLongDay(sorted[0])
        : `del ${formatLongDay(sorted[0])} al ${formatLongDay(sorted[sorted.length - 1])}`;
    postsRepo.create({
      tenantId,
      authorId: opts.authorId,
      type: "aviso",
      title: reason ? `Cerrado: ${reason}` : `${currentTerms().Place} cerrado`,
      content: `${when.charAt(0).toUpperCase()}${when.slice(1)} el ${currentTerms().place} permanece cerrado${reason ? ` (${reason})` : ""}. No hay clases. ¡Nos vemos a la vuelta!`,
      pinned: false,
    });
  }
  return { days, cancelled };
}

/** Vuelve a abrir un día. Las clases canceladas siguen canceladas: se pueden volver a generar. */
export function reopenDay(id: string): void {
  closedDaysRepo.remove(id);
}

/** Clases especiales (agregadas a mano) de un día cerrado. */
export function specialSessionsOn(date: string): ClassSession[] {
  return classSessionsRepo
    .list()
    .filter((s) => s.date === date && s.special && s.status !== "cancelled")
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

/** Agrega una clase suelta en un día cerrado (por ejemplo, un funcional especial de festivo). */
export function addSpecialSession(input: {
  date: string;
  templateId: string;
  startTime: string;
  coachId?: string;
  capacity?: number;
}): ClassSession | null {
  const tenantId = sessionStore.read()?.tenantId;
  const tpl = classTemplatesRepo.getById(input.templateId);
  if (!tenantId || !tpl) return null;
  return classSessionsRepo.create({
    tenantId,
    templateId: tpl.id,
    date: input.date,
    startTime: input.startTime,
    durationMinutes: tpl.durationMinutes,
    capacity: input.capacity ?? tpl.defaultCapacity,
    coachId: input.coachId ?? tpl.defaultCoachId,
    status: "scheduled",
    special: true,
  });
}
