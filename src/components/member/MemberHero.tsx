import { Link } from "@tanstack/react-router";
import { CalendarDays, Flame, Ticket } from "lucide-react";
import { totalAttendance } from "@/components/members/memberDetail/attendance.helpers";
import { useAuth } from "@/contexts/AuthContext";
import { useDataVersion } from "@/lib/data-bus";
import { bookingsRepo } from "@/lib/storage/repositories/bookings.repo";
import { classSessionsRepo } from "@/lib/storage/repositories/classSessions.repo";
import { classTemplatesRepo } from "@/lib/storage/repositories/classTemplates.repo";
import { hasSessionStarted } from "@/lib/services/booking.service";
import { getActiveMembership, getPlan, getPendingMembership } from "@/lib/services/membership.service";
import { formatLongDay } from "@/lib/date";
import { isFixedMode, nextFixedSessions } from "@/lib/services/fixedSlots.service";

/** Saludo del socio arriba del Feed, con el color del box: próxima clase y clases disponibles. */
export function MemberHero() {
  const { currentUser, currentTenant } = useAuth();
  useDataVersion();
  if (!currentUser || currentUser.role !== "member") return null;
  const fixed = isFixedMode(currentTenant);

  const next = fixed
    ? nextFixedSessions(getActiveMembership(currentUser.id), 1)[0]
    : bookingsRepo
    .query({ userId: currentUser.id })
    .filter((b) => b.status === "confirmed")
    .map((b) => classSessionsRepo.getById(b.sessionId))
    .filter((s): s is NonNullable<typeof s> => !!s && s.status !== "cancelled" && !hasSessionStarted(s))
    .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime))[0];
  const tpl = next ? classTemplatesRepo.getById(next.templateId) : null;

  const membership = getActiveMembership(currentUser.id);
  const plan = membership ? getPlan(membership.planId) : null;
  const credits =
    !plan ? (getPendingMembership(currentUser.id) ? "Plan pendiente de pago" : "Sin plan activo")
    : fixed
      ? plan.timesPerWeek ? `${plan.timesPerWeek} ${plan.timesPerWeek === 1 ? "día" : "días"} por semana` : plan.name
    : plan.type === "credits"
      ? `${membership?.creditsRemaining ?? 0} ${membership?.creditsRemaining === 1 ? "clase disponible" : "clases disponibles"}`
      : "Clases ilimitadas";

  const first = currentUser.name.split(" ")[0];
  const done = totalAttendance(currentUser.id);

  return (
    <section
      className="relative mb-6 overflow-hidden rounded-2xl p-5"
      style={{ background: "linear-gradient(135deg, var(--brand), var(--brand-deep))", color: "var(--brand-foreground)" }}
    >
      <div aria-hidden className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
      <div aria-hidden className="absolute -bottom-12 right-12 h-28 w-28 rounded-full bg-white/10" />
      <div className="relative">
        <div className="text-2xl font-semibold">¡Hola, {first}!</div>
        <div className="mt-3 flex items-start gap-2 text-sm">
          <CalendarDays className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          {next ? (
            <span>
              Tu próxima clase: <strong>{tpl?.name ?? "Clase"}</strong>
              <span className="block opacity-90 first-letter:uppercase">
                {formatLongDay(next.date)} · {next.startTime} h
              </span>
            </span>
          ) : (
            <span>{fixed ? "Todavía no tienes turnos asignados." : "No tienes clases reservadas."}</span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Link
            to={fixed ? "/membresia" : "/reservas"}
            className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-[#0E2A3A] shadow-sm"
          >
            {fixed ? "Ver mis turnos" : next ? "Ver reservas" : "Reservar una clase"}
          </Link>
          <Link
            to="/membresia"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-sm font-medium backdrop-blur-sm"
          >
            <Ticket className="h-3.5 w-3.5" strokeWidth={2} />
            {credits}
          </Link>
          {done > 0 && (
            <Link
              to="/mi-cuenta"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-sm font-medium backdrop-blur-sm"
            >
              <Flame className="h-3.5 w-3.5" strokeWidth={2} />
              {done} {done === 1 ? "clase hecha" : "clases hechas"}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
