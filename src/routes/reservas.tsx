import { useNavigate } from "@tanstack/react-router";
import { createFileRoute } from "@tanstack/react-router";
import { useRequireModule } from "@/hooks/useRequireModule";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarDays, Clock, Lock, MapPin } from "lucide-react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { isFixedMode } from "@/lib/services/fixedSlots.service";
import { closedDayOn } from "@/lib/services/closedDays.service";
import { FeeBanner } from "@/components/member/FeeBanner";
import { hasMultipleLocations, inLocation, listLocations, locationName, sessionLocationId, userLocationId } from "@/lib/services/locations.service";
import { WeekNavigator } from "@/components/classes/WeekNavigator";
import { SessionCard } from "@/components/classes/SessionCard";
import { SessionDetailSheet } from "@/components/classes/SessionDetailSheet";
import { useAuth } from "@/contexts/AuthContext";
import { useDataVersion, notifyDataChanged } from "@/lib/data-bus";
import { classTemplatesRepo } from "@/lib/storage/repositories/classTemplates.repo";
import { classSessionsRepo } from "@/lib/storage/repositories/classSessions.repo";
import { bookingsRepo } from "@/lib/storage/repositories/bookings.repo";

import {
  addDays,
  formatDayHeader,
  startOfWeek,
  toDateKey,
  weekDays,
  formatLongDay,
} from "@/lib/date";
import type { Booking, ClassSession, ClassTemplate } from "@/types";
import {
  bookSession,
  findSameActivityBookingOnDay,
  hasSessionStarted,
  isLateCancellation,
  lateCancelBlockedReason,
  memberCancelRule,
  cancelBooking,
  getUserBooking,
  bookingWindowCheck,
  bookingWindowMessage,
  getWeeklyOpenDay,
  weekOpensOn,
  getBookingWindowDays,
} from "@/lib/services/booking.service";



import { getPublishedWodByDate } from "@/lib/services/wods.service";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { WodViewer } from "@/components/wods/WodViewer";
import { cloudBookSession, cloudCancelBooking, isCloudSession } from "@/lib/cloud/bookings";

export const Route = createFileRoute("/reservas")({ component: ReservasPage });

function ReservasPage() {
  useRequireModule("reservas");
  const { currentUser, currentTenant, tenantUsers } = useAuth();
  const dataVersion = useDataVersion();
  const navigate = useNavigate();
  // Turnos fijos: el socio no reserva; sus turnos están en Membresía.
  const memberInFixed = currentUser?.role === "member" && isFixedMode(currentTenant);
  useEffect(() => {
    if (memberInFixed) navigate({ to: "/membresia" });
  }, [memberInFixed, navigate]);

  const [monday, setMonday] = useState<Date>(() => startOfWeek(new Date()));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Clase que el socio está por reservar o cancelar, a la espera de que confirme. */
  const [pending, setPending] = useState<{ session: ClassSession; action: "book" | "cancel" } | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => toDateKey(new Date()));
  // Sedes: el socio ve primero su sede principal; puede cambiar a otra o ver todas.
  const locations = useMemo(() => listLocations(), [dataVersion]);
  const multiLocation = locations.length > 1;
  const [locationFilter, setLocationFilter] = useState<string | null>(null);
  const [locationTouched, setLocationTouched] = useState(false);
  useEffect(() => {
    if (!multiLocation || locationTouched || !currentUser) return;
    setLocationFilter(currentUser.role === "member" ? userLocationId(currentUser) : null);
  }, [multiLocation, locationTouched, currentUser]);


  const templates = useMemo(() => classTemplatesRepo.list(), [dataVersion]);
  const templateById = useMemo(
    () => new Map(templates.map((t) => [t.id, t])),
    [templates],
  );
  const userById = useMemo(
    () => new Map(tenantUsers.map((u) => [u.id, u])),
    [tenantUsers],
  );

  const days = weekDays(monday);
  const fromKey = toDateKey(days[0]);
  const toKey = toDateKey(days[6]);

  const sessionsThisWeek = useMemo(() => {
    return classSessionsRepo
      .list()
      .filter((s) => s.date >= fromKey && s.date <= toKey)
      .filter((s) => inLocation(s, locationFilter))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [fromKey, toKey, dataVersion, locationFilter]);

  const byDay = useMemo(() => {
    const m = new Map<string, ClassSession[]>();
    days.forEach((d) => m.set(toDateKey(d), []));
    sessionsThisWeek.forEach((s) => m.get(s.date)?.push(s));
    return m;
  }, [days, sessionsThisWeek]);

  // Precalcula ocupaciones y reservas propias UNA vez por render (evita
  // O(N sesiones) llamadas a getSessionOccupancy / getUserBooking).
  const { occByS, myBookingByS } = useMemo(() => {
    const allBookings = bookingsRepo
      .list()
      .filter((b) => b.status !== "cancelled");
    const bySession = new Map<string, Booking[]>();
    for (const b of allBookings) {
      const arr = bySession.get(b.sessionId) ?? [];
      arr.push(b);
      bySession.set(b.sessionId, arr);
    }
    const occ = new Map<string, { confirmed: Booking[]; waitlist: Booking[]; offered: Booking[]; capacity: number; free: number }>();
    const mine = new Map<string, Booking>();
    for (const s of sessionsThisWeek) {
      const list = bySession.get(s.id) ?? [];
      const confirmed = list
        .filter((b) => b.status === "confirmed")
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const waitlist = list
        .filter((b) => b.status === "waitlist")
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      // Un lugar ofrecido a alguien de la lista de espera cuenta como ocupado mientras decide.
      const offered = list.filter((b) => b.status === "offered");
      occ.set(s.id, {
        confirmed,
        waitlist,
        offered,
        capacity: s.capacity,
        free: Math.max(0, s.capacity - confirmed.length - offered.length),
      });
      if (currentUser) {
        const own = list.find((b) => b.userId === currentUser.id);
        if (own) mine.set(s.id, own);
      }
    }
    return { occByS: occ, myBookingByS: mine };
  }, [sessionsThisWeek, currentUser]);


  const selected = selectedId
    ? sessionsThisWeek.find((s) => s.id === selectedId) ?? null
    : null;

  const isStaff = currentUser?.role === "admin" || currentUser?.role === "coach";

  const handleCardClick = (s: ClassSession) => {
    if (isStaff) {
      setSelectedId(s.id);
      return;
    }
    // Miembro: reservar / cancelar / lista de espera
    if (!currentUser) return;
    if (s.status === "cancelled") {
      toast.error("La sesión está cancelada");
      return;
    }
    if (hasSessionStarted(s)) {
      toast.error("Esta clase ya pasó");
      return;
    }
    const existing = getUserBooking(s.id, currentUser.id);
    if (!existing) {
      // Límite de días de antelación del box
      const win = bookingWindowCheck(s);
      if (!win.open) {
        toast.error("Todavía no se puede reservar esta clase", {
          description: bookingWindowMessage(win.days, win.opensOn, win.weekStart),
        });
        return;
      }
      // Aviso antes de abrir el cartel si ya tiene esta actividad ese día
      const same = findSameActivityBookingOnDay(s.id, currentUser.id);
      if (same) {
        toast.error(`Ya tienes ${same.activityName} ese día a las ${same.session.startTime}`, {
          description: "Solo puedes reservar una vez por actividad y día.",
        });
        return;
      }
    }
    setPending({ session: s, action: existing ? "cancel" : "book" });
  };

  /** "CrossFit · 29/10 · 19:00 h" */
  const shortClassLabel = (s: ClassSession) => {
    const [, m, d] = s.date.split("-");
    return `${templateById.get(s.templateId)?.name ?? "Clase"} · ${d}/${m} · ${s.startTime} h`;
  };
  /** Recordatorio de la ventana de cancelación del box. */
  const cancelReminder = (s: ClassSession) => {
    const h = isLateCancellation(s).windowHours;
    const hh = h === 1 ? "1 hora" : `${h} horas`;
    return currentTenant?.settings?.lateCancelPolicy === "block"
      ? `Recuerda: puedes cancelar hasta ${hh} antes. Después ya no se puede cancelar desde la app.`
      : `Recuerda que puedes cancelar sin penalización hasta ${hh} antes.`;
  };

  const confirmPending = async () => {
    if (!pending || !currentUser) return;
    const s = pending.session;
    setPending(null);
    const existing = getUserBooking(s.id, currentUser.id);
    const cloud = isCloudSession();
    if (existing) {
      const res = cloud ? await cloudCancelBooking(existing.id) : cancelBooking(existing.id, currentUser.role);
      if (!res.ok) toast.error(res.reason ?? "No se pudo cancelar");
      else {
        toast.success("Reserva cancelada");
        if (res.promoted)
          toast.info("Alguien de la lista de espera ha pasado a confirmado");
      }
    } else {
      const res = cloud ? await cloudBookSession(s.id) : bookSession(s.id, currentUser.id, { actorRole: currentUser.role });
      if (!res.ok) toast.error(res.reason ?? "No se pudo reservar");
      else if (res.booking?.status === "waitlist")
        toast("Añadido a lista de espera", {
          description: `Posición #${res.booking.position}`,
        });
      else
        toast.success(`Reserva confirmada: ${shortClassLabel(s)}`, {
          description: cancelReminder(s),
        });
    }
    notifyDataChanged();
  };
  const renderDayColumn = (d: Date, opts: { showHeader?: boolean } = { showHeader: true }) => {
    const key = toDateKey(d);
    const closed = closedDayOn(key);
    // Día cerrado (festivo): no se muestran sus clases canceladas, solo el cartel.
    const items = closed ? (byDay.get(key) ?? []).filter((s) => s.special && s.status !== "cancelled") : byDay.get(key) ?? [];
    const isToday = key === toDateKey(new Date());
    const showHeader = opts.showHeader !== false;
    const wod = closedDayOn(key) ? null : getPublishedWodByDate(key);
    return (
      <div key={key} className="min-w-0">
        {showHeader && (
          <div
            className={`mb-2 flex items-center gap-2 text-xs font-medium ${
              isToday ? "text-brand" : "text-muted-foreground"
            }`}
            style={isToday ? { color: "var(--brand)" } : undefined}
          >
            <CalendarDays className="h-3.5 w-3.5" strokeWidth={1.5} />
            {formatDayHeader(d)}
          </div>
        )}
        {wod && (
          <div className="mb-2">
            <WodViewer wod={wod} defaultOpen={isToday} />
          </div>
        )}
        <div className="space-y-2">
          {closed && (
            <div
              className="rounded-md border p-4 text-center text-xs"
              style={{ borderColor: "color-mix(in srgb, var(--brand) 40%, transparent)", backgroundColor: "color-mix(in srgb, var(--brand) 8%, transparent)" }}
            >
              <div className="font-semibold">{items.length ? "Horario especial" : "Cerrado"}</div>
              {closed.reason && <div className="mt-0.5 text-muted-foreground">{closed.reason}</div>}
              {items.length > 0 && <div className="mt-0.5 text-muted-foreground">Solo estas clases:</div>}
            </div>
          )}
          {!closed && items.length === 0 && (
            <div className="rounded-md border border-dashed border-border/60 p-6 text-center text-xs text-muted-foreground">
              Sin clases programadas
            </div>
          )}
          {items.map((s) => {
            const tpl = templateById.get(s.templateId);
            const coach = s.coachId ? userById.get(s.coachId) : undefined;
            const myBooking = myBookingByS.get(s.id) ?? null;
            const occ = occByS.get(s.id);
            return (
              <div key={s.id} className="space-y-1.5">
                <SessionCard
                  session={s}
                  template={tpl}
                  coach={coach}
                  onClick={() => handleCardClick(s)}
                  active={selectedId === s.id}
                  occupancy={occ}
                  past={hasSessionStarted(s)}
                  booked={
                    !isStaff && myBooking && myBooking.status !== "cancelled"
                      ? (myBooking.status as "confirmed" | "waitlist" | "offered")
                      : undefined
                  }
                />

                {!isStaff && !myBooking && s.status !== "cancelled" && !hasSessionStarted(s) && (() => {
                  const win = bookingWindowCheck(s);
                  return win.open || !win.opensOn ? null : (
                    <p className="px-1 text-[11px] text-muted-foreground">
                      Reserva disponible desde el {formatLongDay(win.opensOn)}
                    </p>
                  );
                })()}

                {!isStaff && myBooking && occ && (
                  <MemberBadge
                    myBookingId={myBooking.id}
                    waitlist={occ.waitlist}
                    confirmed={occ.confirmed}
                  />
                )}
              </div>
            );
          })}

        </div>
      </div>
    );
  };

  return (
    <AppLayout>

      <PageHeader
        help={currentUser?.role === "admin" ? "reservas" : currentUser?.role === "coach" ? "coach-lista" : "reservar"}
        title={isFixedMode(currentTenant) ? "Horario" : "Reservas"}
        description={
          isFixedMode(currentTenant)
            ? "Calendario semanal de clases con los socios que tienen turno fijo en cada una."
            : "Calendario semanal de clases. Reserva, cancela o gestiona asistentes."
        }
      />

      <FeeBanner />

      {!isStaff && currentUser && (
        <MyUpcomingClasses
          userId={currentUser.id}
          templateById={templateById}
          onCancel={(session) => setPending({ session, action: "cancel" })}
          version={dataVersion}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <WeekNavigator
          monday={monday}
          onPrev={() => setMonday(addDays(monday, -7))}
          onNext={() => setMonday(addDays(monday, 7))}
          onToday={() => {
            setMonday(startOfWeek(new Date()));
            setSelectedDayKey(toDateKey(new Date()));
          }}
        />
        {!isStaff && currentTenant && getWeeklyOpenDay(currentTenant.id) !== null && (() => {
          const opensOn = weekOpensOn(toDateKey(monday), getWeeklyOpenDay(currentTenant.id)!);
          return opensOn > toDateKey(new Date()) ? (
            <p className="flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-xs">
              <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />
              Esta semana se abre el {formatLongDay(opensOn)} a las 00:00
            </p>
          ) : null;
        })()}
        {!isStaff && currentTenant && getWeeklyOpenDay(currentTenant.id) === null && getBookingWindowDays(currentTenant.id) > 0 && (
          <p className="text-xs text-muted-foreground">
            {getBookingWindowDays(currentTenant.id) === 1
              ? "Las reservas se abren el mismo día de la clase."
              : `Puedes reservar con hasta ${getBookingWindowDays(currentTenant.id)} días de antelación (hoy incluido).`}
          </p>
        )}
      </div>

      {multiLocation && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Sede">
          {[{ id: null as string | null, name: "Todas las sedes" }, ...locations].map((l) => {
            const active = locationFilter === l.id;
            return (
              <button
                key={l.id ?? "all"}
                type="button"
                aria-pressed={active}
                onClick={() => { setLocationFilter(l.id); setLocationTouched(true); }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {l.id && <MapPin className="h-3 w-3" strokeWidth={1.75} />}
                {l.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Selector de día (solo móvil) */}
      <div className="md:hidden mb-4 -mx-4 px-4 overflow-x-auto">
        <div className="flex gap-2 min-w-max">
          {days.map((d) => {
            const key = toDateKey(d);
            const isSel = key === selectedDayKey;
            const isToday = key === toDateKey(new Date());
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedDayKey(key)}
                aria-pressed={isSel}
                className={`shrink-0 flex flex-col items-center justify-center w-12 h-14 rounded-md border text-xs font-medium transition-colors ${
                  isSel
                    ? "border-foreground bg-foreground text-background"
                    : isToday
                      ? "border-border bg-muted text-foreground"
                      : "border-border text-muted-foreground"
                }`}
              >
                <span className="uppercase">{formatDayHeader(d).split(" ")[0]}</span>
                <span className="text-base font-semibold">{d.getDate()}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop: 7 columnas · Móvil: día seleccionado */}
      <div className="hidden md:grid md:grid-cols-7 gap-3">
        {days.map((d) => renderDayColumn(d))}
      </div>
      <div className="md:hidden">
        {(() => {
          const d = days.find((x) => toDateKey(x) === selectedDayKey) ?? days[0];
          return renderDayColumn(d, { showHeader: false });
        })()}
      </div>


      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          {pending && (() => {
            const tpl = templateById.get(pending.session.templateId);
            const name = tpl?.name ?? "la clase";
            const when = `${formatLongDay(pending.session.date)} a las ${pending.session.startTime}`;
            const occ = occByS.get(pending.session.id);
            const full = pending.action === "book" && !!occ && occ.free <= 0;
            // Socio cancelando: según el plazo y la política del gimnasio, se descuenta o ya no puede.
            const myBooking = pending.action === "cancel" && currentUser ? getUserBooking(pending.session.id, currentUser.id) : null;
            const isMemberActor = currentUser?.role === "member";
            const cancelRule = myBooking && isMemberActor ? memberCancelRule(myBooking, pending.session) : null;
            const cancelBlocked = !!cancelRule && !cancelRule.allowed;
            return (
              <>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {pending.action === "book" ? (full ? "Lista de espera" : "Confirmar reserva") : "Cancelar reserva"}
                  </AlertDialogTitle>
                  <AlertDialogDescription asChild>
                    <div className="space-y-2">
                      {pending.action === "book" && full && (
                        <p>{`La clase de ${name} del ${when} está completa. ¿Quieres entrar en la lista de espera?`}</p>
                      )}
                      {pending.action === "book" && !full && (
                        <>
                          <p className="text-base font-semibold text-foreground">{shortClassLabel(pending.session)}</p>
                          <p className="text-xs">{cancelReminder(pending.session)}</p>
                        </>
                      )}
                      {pending.action === "cancel" && !cancelBlocked && (
                        <p>{`¿Cancelar tu reserva de ${shortClassLabel(pending.session)}?`}</p>
                      )}
                      {pending.action === "cancel" && cancelRule?.charged && (
                        <p className="text-xs">Faltan menos de {cancelRule.windowHours === 1 ? "1 hora" : `${cancelRule.windowHours} horas`}: si cancelas, la clase se te descuenta igual.</p>
                      )}
                      {cancelBlocked && cancelRule && <p>{lateCancelBlockedReason(cancelRule.windowHours)}</p>}
                    </div>
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{pending.action === "book" ? "Cancelar" : cancelBlocked ? "Entendido" : "Volver"}</AlertDialogCancel>
                  {!cancelBlocked && (
                    <AlertDialogAction onClick={confirmPending}>
                      {pending.action === "book" ? (full ? "Entrar en espera" : "Confirmar") : "Sí, cancelar"}
                    </AlertDialogAction>
                  )}
                </AlertDialogFooter>
              </>
            );
          })()}
        </AlertDialogContent>
      </AlertDialog>

      <SessionDetailSheet
        open={!!selected}
        onOpenChange={(o) => !o && setSelectedId(null)}
        session={selected}
        template={selected ? templateById.get(selected.templateId) : undefined}
        coach={selected?.coachId ? userById.get(selected.coachId) : undefined}
        tenantUsers={tenantUsers}
      />
    </AppLayout>
  );
}

function MemberBadge({
  myBookingId,
  waitlist,
  confirmed,
}: {
  myBookingId: string;
  waitlist: Booking[];
  confirmed: Booking[];
}) {
  const inWait = waitlist.find((b) => b.id === myBookingId);
  const isConfirmed = confirmed.some((b) => b.id === myBookingId);
  if (isConfirmed) {
    return (
      <div className="text-[11px] font-medium text-emerald-400 flex items-center gap-1 pl-1">
        <Clock className="h-3 w-3" strokeWidth={1.5} /> Reservado
      </div>
    );
  }
  if (inWait) {
    return (
      <div className="text-[11px] font-medium text-amber-400 flex items-center gap-1 pl-1">
        <Clock className="h-3 w-3" strokeWidth={1.5} /> Lista de espera · #{inWait.position}
      </div>
    );
  }
  return null;
}

/** Bloque visible arriba de Reservas con las próximas clases del socio. */
function MyUpcomingClasses({
  userId,
  templateById,
  onCancel,
  version,
}: {
  userId: string;
  templateById: Map<string, ClassTemplate>;
  onCancel: (session: ClassSession) => void;
  version: number;
}) {
  const items = useMemo(() => {
    return bookingsRepo
      .query({ userId })
      .filter((b) => b.status === "confirmed" || b.status === "waitlist" || b.status === "offered")
      .map((b) => ({ b, s: classSessionsRepo.getById(b.sessionId) }))
      .filter((x): x is { b: Booking; s: ClassSession } => !!x.s && x.s.status !== "cancelled" && !hasSessionStarted(x.s))
      .sort((a, b) => (a.s.date + a.s.startTime).localeCompare(b.s.date + b.s.startTime))
      .slice(0, 5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, version]);

  return (
    <section className="mb-5 rounded-lg border border-[var(--brand)]/40 bg-card p-4">
      <h2 className="text-sm font-semibold flex items-center gap-2">
        <CalendarDays className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--brand)" }} />
        Mis próximas clases
      </h2>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Todavía no tienes clases reservadas. Elige una en el calendario de abajo.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {items.map(({ b, s }) => {
            const tpl = templateById.get(s.templateId);
            return (
              <li key={b.id} className="flex items-center gap-3 py-2">
                <span
                  aria-hidden
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: tpl?.color ?? "var(--brand)" }}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">
                    {tpl?.name ?? "Clase"} · {s.startTime}
                  </div>
                  <div className="text-xs text-muted-foreground first-letter:uppercase">
                    {formatLongDay(s.date)}
                    {hasMultipleLocations() && ` · ${locationName(sessionLocationId(s))}`}
                    {b.status === "waitlist" && ` · en espera (#${b.position ?? "?"})`}
                    {b.status === "offered" && " · ¡lugar libre! confírmalo arriba"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onCancel(s)}
                  className="shrink-0 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                  Cancelar
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
