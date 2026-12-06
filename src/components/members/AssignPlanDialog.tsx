import { planKindLabel } from "@/lib/planDuration";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { membershipPlansRepo } from "@/lib/storage/repositories/membershipPlans.repo";
import { assignMembership, getActiveMembership, hasUsedPlan } from "@/lib/services/membership.service";
import { isFixedMode, setFixedSlots } from "@/lib/services/fixedSlots.service";
import { FixedSlotsPicker } from "./FixedSlotsPicker";
import { useAuth } from "@/contexts/AuthContext";
import { parseDateKey, toDateKey } from "@/lib/date";
import { notifyDataChanged } from "@/lib/data-bus";
import { registerPayment } from "@/lib/services/membership.service";
import type { FixedSlot, PaymentMethod } from "@/types";
import { formatMoney, formatPlanPrice } from "@/lib/format";
import { PAYMENT_METHOD_LABEL } from "@/types";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  userId: string;
}

export function AssignPlanDialog({ open, onOpenChange, userId }: Props) {
  const plans = useMemo(() => membershipPlansRepo.list().filter((p) => p.active), []);
  const [planId, setPlanId] = useState<string>(plans[0]?.id ?? "");
  const [startDate, setStartDate] = useState(toDateKey(new Date()));
  const [withPayment, setWithPayment] = useState(true);
  const [method, setMethod] = useState<PaymentMethod>("tarjeta");
  // Turnos fijos: al asignar el plan se eligen sus días y horarios.
  const { currentTenant } = useAuth();
  const fixed = isFixedMode(currentTenant);
  const [slots, setSlots] = useState<FixedSlot[]>([]);

  useEffect(() => {
    if (open) {
      setPlanId(plans[0]?.id ?? "");
      setStartDate(toDateKey(new Date()));
      setWithPayment(true);
      setMethod("tarjeta");
      // Si ya tenía turnos, se proponen los mismos.
      setSlots(getActiveMembership(userId)?.fixedSlots ?? []);
    }
  }, [open, plans, userId]);

  const plan = plans.find((p) => p.id === planId);

  const submit = () => {
    if (!plan) return toast.error("Selecciona un plan");
    if (fixed && plan.timesPerWeek && slots.length > plan.timesPerWeek) {
      return toast.error(`Su plan es de ${plan.timesPerWeek} días por semana: quita turnos`);
    }
    const paid = withPayment && plan.priceMonthly > 0;
    // Sin pago registrado, el plan queda "Pendiente de pago" y no corre hasta que se cobre.
    const res = assignMembership(userId, plan.id, parseDateKey(startDate), { pending: !paid });
    if (!res.ok || !res.membership) return toast.error(res.reason ?? "No se pudo asignar");
    if (fixed) setFixedSlots(res.membership.id, slots);
    if (withPayment && plan.priceMonthly > 0) {
      registerPayment({
        userId,
        membershipId: res.membership.id,
        amount: plan.priceMonthly,
        method,
        date: startDate,
        notes: `Alta ${plan.name}`,
        undo: { membershipId: res.membership.id, prev: null },
      });
    }
    toast.success(
      plan.priceMonthly > 0 && !paid ? "Plan asignado: pendiente de pago" : "Plan asignado",
      plan.priceMonthly > 0 && !paid
        ? { description: "Empieza a correr cuando registres el pago." }
        : undefined,
    );
    notifyDataChanged();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Asignar plan</DialogTitle>
        </DialogHeader>
        {plans.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay planes activos. Crea uno en Configuración → Planes y precios.
          </p>
        ) : (
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Plan</Label>
              <Select value={planId} onValueChange={setPlanId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {plans.map((p) => (
                    <SelectItem
                      key={p.id}
                      value={p.id}
                      disabled={!!p.oncePerMember && hasUsedPlan(userId, p.id)}
                    >
                      {p.name} — {formatPlanPrice(p.priceMonthly)}
                      {fixed
                        ? p.timesPerWeek
                          ? ` · ${p.timesPerWeek} días/semana`
                          : ""
                        : ` · ${planKindLabel(p)}${p.type === "credits" && p.maxBookingsPerWeek ? ` (máx. ${p.maxBookingsPerWeek}/semana)` : ""}`}
                      {p.oncePerMember && hasUsedPlan(userId, p.id) ? " · ya lo usó" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {fixed && plan && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Turnos fijos{plan.timesPerWeek ? ` (${plan.timesPerWeek} ${plan.timesPerWeek === 1 ? "día" : "días"} por semana)` : ""}
                </Label>
                <FixedSlotsPicker value={slots} onChange={setSlots} max={plan.timesPerWeek} userId={userId} />
              </div>
            )}
            {(withPayment || (plan?.priceMonthly ?? 0) === 0) && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Empieza el</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
            )}
            {(plan?.priceMonthly ?? 0) > 0 && !withPayment && (
              <p className="text-xs text-muted-foreground">
                Queda <strong>pendiente de pago</strong>: el plan empieza a correr el día que registres
                el pago y hasta entonces no puede reservar.
              </p>
            )}
            {(plan?.priceMonthly ?? 0) > 0 && (
            <div className="flex items-center gap-2 pt-1">
              <Checkbox
                id="pay"
                checked={withPayment}
                onCheckedChange={(v) => setWithPayment(!!v)}
              />
              <Label htmlFor="pay" className="text-sm font-normal">
                Registrar pago de {formatMoney(plan?.priceMonthly ?? 0)}
              </Label>
            </div>
            )}
            {withPayment && (plan?.priceMonthly ?? 0) > 0 && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Método de pago</Label>
                <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[]).map((m) => (
                      <SelectItem key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={submit} disabled={plans.length === 0}>Asignar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
