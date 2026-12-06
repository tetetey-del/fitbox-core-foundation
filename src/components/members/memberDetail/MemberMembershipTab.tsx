import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { describeSlots, isFixedMode } from "@/lib/services/fixedSlots.service";
import { EditFixedSlotsDialog } from "../FixedSlotsPicker";
import { Ban, CalendarClock, Minus, Plus, RotateCcw, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  adjustCredits,
  cancelMembership,
  getActiveMembership,
  getPendingMembership,
  getUpcomingMembership,
  getPlan,
} from "@/lib/services/membership.service";
import { notifyDataChanged } from "@/lib/data-bus";
import { formatDate } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { getFeeDue } from "@/lib/services/fees.service";
import { EditMembershipDatesDialog } from "./EditMembershipDatesDialog";
import { planKindLabel } from "@/lib/planDuration";

interface Props {
  userId: string;
  onAssign: () => void;
  /** Abre "Registrar pago" (activa un plan pendiente o renueva la cuota). */
  onPay: () => void;
}

/** Bloque de membresía actual: mostrar plan/vigencia y acciones renovar/cancelar. */
export function MemberMembershipTab({ userId, onAssign, onPay }: Props) {
  const { currentTenant, currentUser } = useAuth();
  const fixed = isFixedMode(currentTenant);
  const [editingSlots, setEditingSlots] = useState(false);
  const [editingDates, setEditingDates] = useState(false);
  // Fechas y créditos los toca solo la dueña.
  const isOwner = currentUser?.role === "admin";
  const membership = getActiveMembership(userId);
  const plan = membership ? getPlan(membership.planId) : null;
  // Cuota vencida sin renovar: se puede cobrar y renovar desde aquí.
  const fee = getFeeDue(userId);
  const expired = !membership && fee?.state === "expired" ? fee : null;
  const pending = !membership ? getPendingMembership(userId) : null;
  const pendingPlan = pending ? getPlan(pending.planId) : null;
  const upcoming = !membership ? getUpcomingMembership(userId) : null;
  const upcomingPlan = upcoming ? getPlan(upcoming.planId) : null;

  const handleAdjust = (delta: number) => {
    const res = adjustCredits(userId, delta);
    if (!res.ok) return toast.error(res.reason ?? "No se pudo ajustar");
    toast.success(delta > 0 ? "Clase devuelta" : "Clase descontada", {
      description: res.remaining === 1 ? "Le queda 1 clase." : `Le quedan ${res.remaining} clases.`,
    });
    notifyDataChanged();
  };

  const handleCancel = () => {
    if (!membership) return;
    if (!confirm("¿Cancelar la membresía activa?")) return;
    cancelMembership(membership.id);
    toast.success("Membresía cancelada");
    notifyDataChanged();
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Membresía</h3>
        <div className="flex flex-wrap gap-1">
          <Button variant="outline" size="sm" onClick={onAssign}>
            <Plus className="h-3.5 w-3.5 mr-1" strokeWidth={1.5} />
            Asignar plan
          </Button>
          {membership && (
            <>
              <Button variant="outline" size="sm" onClick={onPay}>
                <RotateCcw className="h-3.5 w-3.5 mr-1" strokeWidth={1.5} />
                Renovar
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCancel}
                className="text-destructive hover:text-destructive"
              >
                <Ban className="h-3.5 w-3.5 mr-1" strokeWidth={1.5} />
                Cancelar
              </Button>
            </>
          )}
        </div>
      </div>
      {membership && plan ? (
        <div className="rounded-lg border border-border bg-card p-4 text-sm">
          <div className="font-medium">{plan.name}</div>
          {fixed ? (
            <div className="mt-2 space-y-1.5">
              <div className="text-xs text-muted-foreground">
                Turnos fijos{plan.timesPerWeek ? ` · ${plan.timesPerWeek} ${plan.timesPerWeek === 1 ? "día" : "días"} por semana` : ""}
              </div>
              {membership.fixedSlots?.length ? (
                <ul className="space-y-0.5">
                  {describeSlots(membership.fixedSlots).map((d) => (
                    <li key={d}>· {d}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-amber-400">Todavía no tiene días y horarios asignados.</p>
              )}
              <Button variant="outline" size="sm" onClick={() => setEditingSlots(true)}>
                <CalendarClock className="mr-1 h-3.5 w-3.5" strokeWidth={1.5} />
                {membership.fixedSlots?.length ? "Cambiar turnos" : "Elegir turnos"}
              </Button>
              <EditFixedSlotsDialog
                open={editingSlots}
                onOpenChange={setEditingSlots}
                membershipId={membership.id}
                userId={userId}
                initial={membership.fixedSlots ?? []}
                max={plan.timesPerWeek}
              />
            </div>
          ) : (
          <div className="text-muted-foreground mt-1">
            {plan.type === "unlimited"
              ? planKindLabel(plan)
              : `${membership.creditsRemaining ?? 0}/${plan.creditsPerMonth} créditos${plan.maxBookingsPerWeek ? ` · máx. ${plan.maxBookingsPerWeek} por semana` : ""}`}
          </div>
          )}
          {!fixed && plan.type === "credits" && isOwner && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Ajustar créditos:</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleAdjust(-1)}
                disabled={(membership.creditsRemaining ?? 0) <= 0}
              >
                <Minus className="h-3.5 w-3.5 mr-1" strokeWidth={1.5} />
                Quitar 1
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleAdjust(1)}>
                <Plus className="h-3.5 w-3.5 mr-1" strokeWidth={1.5} />
                Sumar 1
              </Button>
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>Del {formatDate(membership.startDate)} al {formatDate(membership.endDate)}</span>
            {isOwner && (
              <button
                type="button"
                onClick={() => setEditingDates(true)}
                className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
              >
                <CalendarClock className="h-3 w-3" strokeWidth={1.5} /> Editar fechas
              </button>
            )}
          </div>
          {isOwner && (
            <EditMembershipDatesDialog open={editingDates} onOpenChange={setEditingDates} membership={membership} plan={plan} />
          )}
        </div>
      ) : expired ? (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm">
          <div className="font-medium">Cuota vencida · {expired.plan.name}</div>
          <div className="text-muted-foreground mt-1">
            Venció el {formatDate(expired.endDate)} ({formatMoney(expired.amount)}). {fixed ? "Hasta renovarla, no figura en sus turnos." : "No puede reservar hasta renovarla."}
          </div>
          <Button size="sm" className="mt-3" onClick={onPay}>
            <RotateCcw className="h-3.5 w-3.5 mr-1" strokeWidth={1.5} />
            Cobrar {formatMoney(expired.amount)} y renovar
          </Button>
        </div>
      ) : upcoming && upcomingPlan ? (
        <div className="rounded-lg border border-border p-4 text-sm">
          <div className="font-medium">{upcomingPlan.name} · empieza el {formatDate(upcoming.startDate)}</div>
          <div className="text-muted-foreground mt-1">
            Ya está cobrado. Vence el {formatDate(upcoming.endDate)}. Desde el {formatDate(upcoming.startDate)} puede reservar.
          </div>
          {isOwner && (
            <>
              <Button size="sm" variant="outline" className="mt-3" onClick={() => setEditingDates(true)}>
                <CalendarClock className="h-3.5 w-3.5 mr-1" strokeWidth={1.5} />
                Editar fechas
              </Button>
              <EditMembershipDatesDialog open={editingDates} onOpenChange={setEditingDates} membership={upcoming} plan={upcomingPlan} />
            </>
          )}
        </div>
      ) : pending && pendingPlan ? (
        <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-4 text-sm">
          <div className="font-medium">Pendiente de pago · {pendingPlan.name}</div>
          <div className="text-muted-foreground mt-1">
            El plan empieza a correr cuando registres el pago ({formatMoney(pendingPlan.priceMonthly)}). Hasta entonces no puede reservar.
          </div>
          <Button size="sm" className="mt-3" onClick={onPay}>
            <Wallet className="h-3.5 w-3.5 mr-1" strokeWidth={1.5} />
            Registrar pago y activar
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Sin plan activo.</p>
      )}
    </section>
  );
}
