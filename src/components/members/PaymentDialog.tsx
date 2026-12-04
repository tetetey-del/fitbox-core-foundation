import { useEffect, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PaymentMethod } from "@/types";
import { currencySymbol } from "@/lib/format";
import { PAYMENT_METHOD_LABEL } from "@/types";
import { formatDate, parseDateKey, toDateKey } from "@/lib/date";
import {
  activateOrRenew,
  membershipSnapshot,
  getPlan,
  membershipToCharge,
  periodEnd,
  registerPayment,
  suggestedPeriodStart,
} from "@/lib/services/membership.service";
import { membershipsRepo } from "@/lib/storage/repositories/memberships.repo";
import { Checkbox } from "@/components/ui/checkbox";
import { notifyDataChanged } from "@/lib/data-bus";
import { NumberInput } from "@/components/ui/number-input";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  userId: string;
  membershipId?: string;
  defaultAmount?: number;
}

export function PaymentDialog({
  open,
  onOpenChange,
  userId,
  membershipId,
  defaultAmount,
}: Props) {
  const [amount, setAmount] = useState<number>(defaultAmount ?? 0);
  const [method, setMethod] = useState<PaymentMethod>("tarjeta");
  const [date, setDate] = useState(toDateKey(new Date()));
  const [notes, setNotes] = useState("");
  // Cuota: el pago activa el plan pendiente o renueva el período (desde una fecha editable).
  const target = open
    ? (membershipId ? membershipsRepo.getById(membershipId) : null) ?? membershipToCharge(userId)
    : null;
  const plan = target ? getPlan(target.planId) : null;
  const canBeFee = !!target && !!plan && plan.priceMonthly > 0;
  const [isFee, setIsFee] = useState(true);
  const [start, setStart] = useState("");
  const [startTouched, setStartTouched] = useState(false);
  const suggested = target ? suggestedPeriodStart(target, date) : date;
  const startKey = startTouched && start ? start : suggested;
  const todayKey = toDateKey(new Date());
  const early =
    !!target &&
    target.status === "active" &&
    target.startDate <= todayKey &&
    target.endDate >= todayKey &&
    startKey > todayKey;
  const endKey = plan && startKey ? toDateKey(periodEnd(plan, parseDateKey(startKey))) : "";

  useEffect(() => {
    if (open) {
      setAmount(defaultAmount ?? plan?.priceMonthly ?? 0);
      setMethod("tarjeta");
      setDate(toDateKey(new Date()));
      setNotes("");
      setIsFee(true);
      setStart("");
      setStartTouched(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultAmount]);

  const submit = () => {
    if (amount <= 0) return toast.error("El importe debe ser mayor que 0");
    const fee = canBeFee && isFee && target && plan;
    const undo = fee ? { membershipId: target.id, prev: membershipSnapshot(target.id) } : undefined;
    registerPayment({
      userId,
      membershipId: target?.id ?? membershipId,
      amount,
      method,
      date,
      notes: notes || (fee ? `Cuota ${plan.name}` : undefined),
      undo,
    });
    if (fee) {
      const res = activateOrRenew(target.id, startKey);
      if (!res.ok) return toast.error(res.reason ?? "No se pudo renovar");
      toast.success(target.status === "pending" ? "Pago registrado y plan activado" : "Pago registrado y cuota renovada", {
        description: `${plan.name}: del ${formatDate(startKey)} al ${formatDate(endKey)}.`,
      });
    } else {
      toast.success("Pago registrado");
    }
    notifyDataChanged();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar pago</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Importe ({currencySymbol()})</Label>
              <NumberInput
                min={0}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Método</Label>
              <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[]).map((m) => (
                    <SelectItem key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Fecha</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          {canBeFee && plan && (
            <div className="space-y-2 rounded-md border border-border p-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={isFee} onCheckedChange={(v) => setIsFee(v === true)} />
                {target?.status === "pending"
                  ? `Es la cuota de ${plan.name}: activa el plan`
                  : `Es la cuota de ${plan.name}: renueva el plan`}
              </label>
              {isFee && (
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">El período nuevo empieza el</Label>
                  <Input
                    type="date"
                    value={startKey}
                    onChange={(e) => {
                      setStart(e.target.value);
                      setStartTouched(true);
                    }}
                  />
                  <p className="text-xs text-muted-foreground">
                    {endKey && `Vence el ${formatDate(endKey)}.`}
                    {early
                      ? " Paga antes de vencer: el mes nuevo sigue cuando termina el actual."
                      : ""}
                    {plan.type === "credits" &&
                      (early
                        ? ` Se le suman ${plan.creditsPerMonth} clases.`
                        : ` Arranca con ${plan.creditsPerMonth} clases.`)}
                  </p>
                </div>
              )}
            </div>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Notas</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Opcional"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={submit}>Registrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
