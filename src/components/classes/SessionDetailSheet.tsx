import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Ban } from "lucide-react";
import type { ClassSession, ClassTemplate, User } from "@/types";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { OccupancyBar } from "./OccupancyBar";
import {
  addAttendee,
  cancelBooking,
  cancelSession,
  checkIn,
  getSessionOccupancy,
  hasCheckIn,
  hasSessionStarted,
  isTodaySession,
  undoCheckIn,
} from "@/lib/services/booking.service";
import { useAuth } from "@/contexts/AuthContext";
import { planAllows } from "@/lib/plans";
import { isFixedMode } from "@/lib/services/fixedSlots.service";
import { notifyDataChanged, useDataVersion } from "@/lib/data-bus";
import { AttendeesList } from "./sessionDetail/AttendeesList";
import { classAlerts } from "@/lib/services/coachNotes.service";
import { WaitlistList } from "./sessionDetail/WaitlistList";
import { AddAttendeeCombobox } from "./sessionDetail/AddAttendeeCombobox";
import { cloudBookSession, cloudCancelBooking, isCloudSession } from "@/lib/cloud/bookings";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: ClassSession | null;
  template?: ClassTemplate;
  coach?: User;
  tenantUsers: User[];
}

/**
 * Sheet lateral con la ficha completa de una sesión: ocupación, altas manuales,
 * lista de confirmados/espera y acción de cancelar la sesión completa. Las
 * subvistas viven en `./sessionDetail/*` para mantener este archivo delgado.
 */
export function SessionDetailSheet({
  open, onOpenChange, session, template, coach, tenantUsers,
}: Props) {
  const { currentUser, currentTenant } = useAuth();
  useDataVersion();
  const [addUserId, setAddUserId] = useState<string>("");

  const occ = useMemo(() => (session ? getSessionOccupancy(session.id) : null), [session]);
  const userById = useMemo(() => {
    const m = new Map<string, User>();
    tenantUsers.forEach((u) => m.set(u.id, u));
    return m;
  }, [tenantUsers]);

  if (!session || !occ || !currentUser) return null;

  const isStaff = currentUser.role === "admin" || currentUser.role === "coach";
  // Apuntar o quitar socios (y cancelar la clase entera) es solo del dueño/administrador.
  const isAdmin = currentUser.role === "admin";
  // Los coaches pueden apuntar a alguien, pero solo en las clases del día.
  const isCoach = currentUser.role === "coach";
  // Turnos fijos: no hay reservas; los socios con turno ya están en la lista.
  const fixedMode = isFixedMode(currentTenant);
  const canAdd =
    !fixedMode &&
    session.status !== "cancelled" && !hasSessionStarted(session) && (isAdmin || (isCoach && isTodaySession(session)));

  const alerts = isStaff ? classAlerts(session.date, occ.confirmed.map((b) => b.userId), planAllows(currentTenant, "coachNotes")) : undefined;

  const alreadyBooked = new Set(
    [...occ.confirmed, ...occ.waitlist].map((b) => b.userId),
  );
  const addable = tenantUsers.filter((u) => !alreadyBooked.has(u.id));

  const handleCheckIn = (bookingId: string) => {
    const already = hasCheckIn(bookingId);
    const res = already
      ? undoCheckIn(bookingId, currentUser.role)
      : checkIn(bookingId, currentUser.role);
    if (!res.ok) toast.error(res.reason ?? "Error");
    else toast.success(already ? "Check-in deshecho" : "Check-in registrado");
    notifyDataChanged();
  };

  const handleRemove = async (bookingId: string) => {
    const res = isCloudSession() ? await cloudCancelBooking(bookingId) : cancelBooking(bookingId, currentUser.role);
    if (!res.ok) toast.error(res.reason ?? "No se pudo quitar");
    else {
      toast.success("Reserva eliminada");
      if (res.promoted) toast.info("Se ha promocionado al primero de la lista de espera");
    }
    notifyDataChanged();
  };

  const handleAdd = async () => {
    if (!addUserId) return;
    const res = isCloudSession() ? await cloudBookSession(session.id, addUserId) : addAttendee(session.id, addUserId, currentUser.role);
    if (!res.ok) toast.error(res.reason ?? "No se pudo añadir");
    else toast.success("Asistente añadido");
    setAddUserId("");
    notifyDataChanged();
  };

  const handleCancelSession = () => {
    if (!confirm("¿Cancelar esta sesión? Se cancelarán todas las reservas.")) return;
    cancelSession(session.id);
    toast.success("Sesión cancelada");
    notifyDataChanged();
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{template?.name ?? "Sesión"}</SheetTitle>
          <SheetDescription>
            {session.date} · {session.startTime} · {session.durationMinutes} min
            {coach ? ` · ${coach.name}` : ""}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Ocupación</span>
            <span className="font-medium">
              {occ.confirmed.length}/{occ.capacity}
              {occ.waitlist.length > 0 && (
                <span className="text-muted-foreground"> · +{occ.waitlist.length} lista</span>
              )}
            </span>
          </div>
          <OccupancyBar confirmed={occ.confirmed.length} capacity={occ.capacity} />
        </div>

        {fixedMode && (
          <p className="mt-3 text-xs text-muted-foreground">
            Turnos fijos: aparecen los socios que tienen esta clase en su horario. Los cambios de turno se hacen desde la ficha del socio.
          </p>
        )}

        {!fixedMode && isCoach && !canAdd && session.status !== "cancelled" && !hasSessionStarted(session) && (
          <>
            <Separator className="my-5" />
            <p className="text-xs text-muted-foreground">
              Los coaches pueden apuntar socios solo en las clases del día.
            </p>
          </>
        )}

        {canAdd && (
          <>
            <Separator className="my-5" />
            <AddAttendeeCombobox
              addable={addable}
              addUserId={addUserId}
              onChangeUserId={setAddUserId}
              onAdd={handleAdd}
            />
          </>
        )}

        <Separator className="my-5" />

        <AttendeesList
          confirmed={occ.confirmed}
          userById={userById}
          isStaff={isStaff}
          canRemove={isAdmin && !fixedMode}
          onCheckIn={handleCheckIn}
          onRemove={handleRemove}
          alerts={alerts}
        />

        <WaitlistList
          waitlist={occ.waitlist}
          offered={occ.offered}
          userById={userById}
          isStaff={isAdmin}
          onRemove={handleRemove}
        />

        {isAdmin && session.status !== "cancelled" && (
          <>
            <Separator className="my-5" />
            <Button
              variant="ghost"
              className="w-full text-destructive hover:text-destructive"
              onClick={handleCancelSession}
            >
              <Ban className="h-4 w-4 mr-2" strokeWidth={1.5} />
              Cancelar sesión completa
            </Button>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
