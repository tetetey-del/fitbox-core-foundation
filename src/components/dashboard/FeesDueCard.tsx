import { useMemo, useState } from "react";
import { BellRing, MessageCircle, Wallet } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useDataVersion } from "@/lib/data-bus";
import { Button } from "@/components/ui/button";
import { MemberDetailDialog } from "@/components/members/MemberDetailDialog";
import { waPhone } from "@/components/socios/InvitationsSection";
import { FEE_SOON_DAYS, listFeesDue, shortDate, type FeeDue } from "@/lib/services/fees.service";
import { feeReminderSent } from "@/lib/services/notifications.service";
import { formatMoney } from "@/lib/format";
import type { User } from "@/types";

/** WhatsApp con el recordatorio ya escrito (por si la dueña quiere mandarlo ella además del aviso automático). */
function whatsappFeeUrl(
  due: FeeDue & { user: User },
  boxName: string,
  currency?: string,
): string | null {
  const phone = due.user.profile?.phone;
  if (!phone) return null;
  const first = due.user.name.split(" ")[0];
  const what = `${due.plan.name}, ${formatMoney(due.amount)}`;
  const when =
    due.state === "expired"
      ? `venció el ${shortDate(due.endDate)}`
      : due.state === "today"
        ? "vence hoy"
        : `vence el ${shortDate(due.endDate)}`;
  const text = `¡Hola, ${first}! Te recordamos que tu cuota de ${boxName} (${what}) ${when}. Cuando puedas, pásate a renovarla. ¡Gracias!`;
  return `https://wa.me/${waPhone(phone, currency)}?text=${encodeURIComponent(text)}`;
}

function stateLabel(d: FeeDue): { text: string; cls: string } {
  if (d.state === "expired") {
    const n = -d.days;
    return {
      text: n === 1 ? "Vencida ayer" : `Vencida hace ${n} días`,
      cls: "border-red-500/40 bg-red-500/10 text-red-400",
    };
  }
  if (d.state === "today")
    return { text: "Vence hoy", cls: "border-amber-500/40 bg-amber-500/10 text-amber-400" };
  return {
    text: d.days === 1 ? "Vence mañana" : `Vence en ${d.days} días`,
    cls: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  };
}

/**
 * Panel de la dueña: cuotas por cobrar (vencidas y las que vencen en los próximos días).
 * A cada socia le llega el recordatorio sola; desde aquí se cobra y renueva, o se manda un WhatsApp.
 */
export function FeesDueCard() {
  const { tenantUsers, currentTenant } = useAuth();
  const version = useDataVersion();
  const [open, setOpen] = useState<User | null>(null);
  const fees = useMemo(() => listFeesDue(tenantUsers), [tenantUsers, version]);
  const overdue = fees.filter((f) => f.state === "expired");
  const pending = overdue.reduce((sum, f) => sum + f.amount, 0);
  const boxName = currentTenant?.name ?? "el gimnasio";
  const currency = currentTenant?.settings?.currency;

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <Wallet className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--brand)" }} />
            Cuotas por cobrar
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Vencidas y las que vencen en los próximos {FEE_SOON_DAYS} días. A cada socia le llega el
            recordatorio sola.
          </p>
        </div>
        {overdue.length > 0 && (
          <div className="sm:text-right">
            <div className="text-lg font-semibold tabular-nums">{formatMoney(pending)}</div>
            <div className="text-xs text-muted-foreground">
              {overdue.length} cuota{overdue.length === 1 ? "" : "s"} vencida
              {overdue.length === 1 ? "" : "s"}
            </div>
          </div>
        )}
      </div>

      {fees.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Todo al día: no hay cuotas vencidas ni por vencer. 🎉
        </p>
      ) : (
        <div className="mt-3 divide-y divide-border">
          {fees.map((f) => {
            const label = stateLabel(f);
            const wa = whatsappFeeUrl(f, boxName, currency);
            const sent = feeReminderSent(f);
            return (
              <div key={f.userId} className="py-3 text-sm">
                <button
                  type="button"
                  onClick={() => setOpen(f.user)}
                  className="block w-full text-left"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">{f.user.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatMoney(f.amount)}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">{f.plan.name}</div>
                </button>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-medium ${label.cls}`}
                  >
                    {label.text}
                  </span>
                  {sent && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <BellRing className="h-3 w-3" strokeWidth={1.75} /> Aviso enviado
                    </span>
                  )}
                  <div className="ml-auto flex gap-1">
                    {wa && (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        title="Mandar recordatorio por WhatsApp"
                      >
                        <a
                          href={wa}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`WhatsApp a ${f.user.name}`}
                        >
                          <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </a>
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => setOpen(f.user)}>
                      Cobrar
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <MemberDetailDialog open={!!open} onOpenChange={(o) => !o && setOpen(null)} user={open} />
    </div>
  );
}
