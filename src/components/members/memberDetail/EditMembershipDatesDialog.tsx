import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { notifyDataChanged } from "@/lib/data-bus";
import { formatDate, parseDateKey, toDateKey } from "@/lib/date";
import { planDurationPlain } from "@/lib/planDuration";
import { periodEnd, updateMembershipDates } from "@/lib/services/membership.service";
import type { Membership, MembershipPlan } from "@/types";

/**
 * Editar inicio y vencimiento del plan de un socio (solo la dueña).
 * Al cambiar el inicio, el vencimiento se recalcula según la duración del plan; se puede ajustar a mano.
 */
export function EditMembershipDatesDialog({
  open,
  onOpenChange,
  membership,
  plan,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  membership: Membership;
  plan: MembershipPlan;
}) {
  const [start, setStart] = useState(membership.startDate);
  const [end, setEnd] = useState(membership.endDate);

  useEffect(() => {
    if (open) {
      setStart(membership.startDate);
      setEnd(membership.endDate);
    }
  }, [open, membership.startDate, membership.endDate]);

  const changeStart = (v: string) => {
    setStart(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) setEnd(toDateKey(periodEnd(plan, parseDateKey(v))));
  };

  const save = () => {
    const res = updateMembershipDates(membership.id, start, end);
    if (!res.ok) return toast.error(res.reason ?? "No se pudieron guardar las fechas");
    toast.success("Fechas actualizadas", { description: `Del ${formatDate(start)} al ${formatDate(end)}` });
    notifyDataChanged();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Editar fechas del plan</DialogTitle>
          <DialogDescription>
            {plan.name} · dura {planDurationPlain(plan)}. Si cambias el inicio, el vencimiento se calcula solo; también puedes cambiarlo a mano
            (por ejemplo, para alargarlo por vacaciones).
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="m-start" className="text-xs text-muted-foreground">Empieza el</Label>
            <Input id="m-start" type="date" value={start} onChange={(e) => changeStart(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-end" className="text-xs text-muted-foreground">Vence el</Label>
            <Input id="m-end" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <p className="text-xs text-muted-foreground">Los créditos no cambian. Los recordatorios de cuota se ajustan solos a la nueva fecha.</p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save}>Guardar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
