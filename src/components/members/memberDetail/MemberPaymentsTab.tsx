import { useState } from "react";
import { toast } from "sonner";
import { Trash2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { canUndoPayment, deletePayment, paymentsOf } from "@/lib/services/membership.service";
import { PAYMENT_METHOD_LABEL, type Payment } from "@/types";
import { formatDate } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { notifyDataChanged } from "@/lib/data-bus";

interface Props {
  userId: string;
  onNewPayment: () => void;
}

/** Historial de pagos del socio + botón "Registrar pago". Un pago cobrado por error se puede eliminar. */
export function MemberPaymentsTab({ userId, onNewPayment }: Props) {
  const payments = paymentsOf(userId);
  const [removing, setRemoving] = useState<Payment | null>(null);
  const [undoPlan, setUndoPlan] = useState(true);
  const undoable = removing ? canUndoPayment(removing) : false;

  const confirm = () => {
    if (!removing) return;
    deletePayment(removing.id, { undoPlan: undoable && undoPlan });
    toast.success("Pago eliminado", {
      description: undoable && undoPlan ? "El plan volvió a como estaba antes de ese pago." : undefined,
    });
    notifyDataChanged();
    setRemoving(null);
  };

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Historial de pagos</h3>
        <Button variant="outline" size="sm" onClick={onNewPayment}>
          <Wallet className="h-3.5 w-3.5 mr-1" strokeWidth={1.5} />
          Registrar pago
        </Button>
      </div>
      {payments.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sin pagos registrados.</p>
      ) : (
        <ul className="space-y-1">
          {payments.slice(0, 8).map((p) => (
            <li
              key={p.id}
              className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm"
            >
              <div className="min-w-0">
                <div className="font-medium">{formatMoney(p.amount)}</div>
                <div className="text-xs text-muted-foreground">
                  {formatDate(p.date)} · {PAYMENT_METHOD_LABEL[p.method]}
                  {p.notes ? ` · ${p.notes}` : ""}
                </div>
              </div>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                aria-label="Eliminar pago"
                title="Eliminar pago"
                onClick={() => {
                  setUndoPlan(true);
                  setRemoving(p);
                }}
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.5} />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¿Eliminar el pago de {removing ? formatMoney(removing.amount) : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {removing && `Del ${formatDate(removing.date)} · ${PAYMENT_METHOD_LABEL[removing.method]}. `}
              Úsalo si el pago se cargó por error. No se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {undoable && (
            <label className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-3 text-sm">
              <Checkbox className="mt-0.5" checked={undoPlan} onCheckedChange={(v) => setUndoPlan(v === true)} />
              <span>
                Deshacer también lo que hizo en el plan
                <span className="block text-xs text-muted-foreground">
                  {removing?.undo?.prev
                    ? "El plan vuelve a las fechas y clases que tenía antes de este pago."
                    : "El plan vuelve a quedar pendiente de pago."}
                </span>
              </span>
            </label>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Eliminar pago
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
