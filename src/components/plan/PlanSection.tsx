import { Check, Crown } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { PLANS, PLAN_FEATURE_LABEL, annualPrice, countActive, overPlanInTrial, periodPrice, planOf, subscriptionOf, trialDaysLeft } from "@/lib/plans";
import { formatDate } from "@/lib/date";
import { listLocations } from "@/lib/services/locations.service";
import { SupportContact } from "./SupportContact";
import { PaymentInfoBox } from "./PaymentInfoBox";

/** Configuración → Tu plan y ayuda. Solo el dueño. */
export function PlanSection() {
  const { currentTenant } = useAuth();
  const sub = subscriptionOf(currentTenant);
  const plan = planOf(currentTenant);
  const left = trialDaysLeft(sub);
  const members = countActive("member");
  const coaches = countActive("coach");
  const over = overPlanInTrial(currentTenant);
  const missing = (Object.keys(PLAN_FEATURE_LABEL) as Array<keyof typeof PLAN_FEATURE_LABEL>).filter(
    (f) => !plan.features.includes(f),
  );

  const statusText =
    sub.status === "trial"
      ? left !== null && left > 0
        ? `Prueba gratis · quedan ${left} día${left === 1 ? "" : "s"}${sub.trialEndsAt ? ` (hasta el ${formatDate(sub.trialEndsAt.slice(0, 10))})` : ""}`
        : "La prueba gratis terminó"
      : sub.status === "blocked"
        ? "Bloqueado"
        : `Activo · pago ${sub.billingPeriod === "annual" ? "anual" : "mensual"}${sub.nextChargeOn ? ` · se renueva el ${formatDate(sub.nextChargeOn)}` : ""}`;
  const annual = sub.billingPeriod === "annual" && sub.status === "active";

  return (
    <>
      <section id="plan" className="scroll-mt-20 space-y-4 rounded-lg border border-border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Crown className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--brand)" }} />
              Tu plan: {plan.name}
            </h2>
            <p className="text-sm text-muted-foreground">{statusText}</p>
          </div>
          <div className="text-right text-sm">
            <div className="font-semibold">{periodPrice(plan, annual ? "annual" : "monthly")} € / {annual ? "año" : "mes"}</div>
          </div>
        </div>

        <PaymentInfoBox />

        <div className="grid gap-2 sm:grid-cols-3">
          <Usage label="Socios" value={members} max={plan.maxMembers} />
          <Usage label="Coaches" value={coaches} max={plan.maxCoaches} />
          <Usage label="Sedes" value={Math.max(1, listLocations().length)} max={plan.maxLocations} />
        </div>

        {over && (
          <p className="rounded-md border border-amber-400/40 bg-amber-400/10 p-3 text-sm">
            Tienes {over.members} socios y el plan Pro llega hasta {over.max}. Durante la prueba no pasa nada; al terminarla,
            te corresponde el plan Business ({PLANS.business.priceMonthly} €/mes).
          </p>
        )}

        <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
          {plan.highlights.map((h) => (
            <li key={h} className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} style={{ color: "var(--brand)" }} />
              {h}
            </li>
          ))}
        </ul>

        {missing.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Con el plan Pro sumas: {missing.map((f) => PLAN_FEATURE_LABEL[f]).join(", ")}.
          </p>
        )}

        <details className="rounded-md border border-border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Ver todos los planes</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {Object.values(PLANS).map((p) => (
              <div key={p.id} className={`rounded-md border p-3 ${p.id === plan.id ? "border-[var(--brand)]" : "border-border"}`}>
                <div className="flex items-baseline justify-between">
                  <span className="font-semibold">{p.name}</span>
                  <span className="text-xs text-muted-foreground">{p.priceMonthly} €/mes · {annualPrice(p.priceMonthly)} €/año</span>
                </div>
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {p.highlights.map((h) => <li key={h}>· {h}</li>)}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Pagando el año entero tienes un 20 % de descuento. Para cambiar de plan o pasar al pago anual, escríbeme y lo
            cambio en el momento.
          </p>
        </details>
      </section>

      <section id="ayuda" className="scroll-mt-20 space-y-3 rounded-lg border border-border bg-card p-6">
        <div>
          <h2 className="text-base font-semibold">¿Necesitas ayuda?</h2>
          <p className="text-sm text-muted-foreground">
            Dudas, problemas o ideas para la app: escríbeme directamente, sea por WhatsApp o por email.
          </p>
        </div>
        <SupportContact boxName={currentTenant?.name} />
      </section>
    </>
  );
}

function Usage({ label, value, max }: { label: string; value: number; max: number | null }) {
  const full = max !== null && value >= max;
  return (
    <div className="rounded-md border border-border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-lg font-semibold ${full ? "text-amber-400" : ""}`}>
        {value}
        <span className="text-sm font-normal text-muted-foreground"> / {max === null ? "ilimitados" : max}</span>
      </div>
    </div>
  );
}
