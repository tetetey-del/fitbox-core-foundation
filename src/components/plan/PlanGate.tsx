import { useState } from "react";
import { Clock, Lock, Users, X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { PLANS, isBlocked, overPlanInTrial, subscriptionOf, trialDaysLeft, trialExpired } from "@/lib/plans";
import { formatDate, toDateKey } from "@/lib/date";
import { SupportContact } from "./SupportContact";
import { PaymentInfoBox } from "./PaymentInfoBox";
import { currentTerms } from "@/lib/placeTerms";

/**
 * Aviso al dueño cuando faltan 5 días o menos para que termine la prueba,
 * y también cuando ya terminó (la app sigue funcionando hasta que la plataforma la pause).
 */
export function TrialBanner() {
  const { currentTenant, currentUser } = useAuth();
  if (currentUser?.role !== "admin") return null;
  const sub = subscriptionOf(currentTenant);
  const left = trialDaysLeft(sub);
  const ended = trialExpired(sub);
  if (left === null || (!ended && left > 5)) return null;
  return (
    <div className="mb-6 rounded-lg border p-4" style={{ borderColor: "color-mix(in srgb, var(--brand) 45%, transparent)", backgroundColor: "color-mix(in srgb, var(--brand) 10%, transparent)" }}>
      <div className="flex items-start gap-3">
        <Clock className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.5} style={{ color: "var(--brand)" }} />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="font-medium">
            {ended ? "Tu prueba gratis terminó" : left <= 1 ? "Tu prueba gratis termina mañana" : `Tu prueba gratis termina en ${left} días`}
          </div>
          <p className="text-sm text-muted-foreground">
            {ended
              ? "Elige un plan para que tu app no se pause. Si se pausa, ni tú ni tus socios podréis entrar hasta activarla. Escríbeme y la dejo activa en el momento:"
              : "¿Te está gustando Kinflow? Si tienes alguna duda, escríbeme y lo vemos. Para seguir usando la app, elige un plan:"} Starter {PLANS.starter.priceMonthly} €, Pro {PLANS.pro.priceMonthly} € o Business {PLANS.business.priceMonthly} € al mes, o un 20 % menos pagando el año entero.
          </p>
          <div className="flex flex-wrap gap-2">
            <SupportContact compact boxName={currentTenant?.name} message={`Hola, soy de ${currentTenant?.name ?? `mi ${currentTerms().place}`}. Mi prueba de Kinflow ${ended ? "terminó" : "está por terminar"} y quiero elegir un plan.`} />
            <Button asChild size="sm" variant="ghost">
              <Link to="/configuracion" hash="plan">Ver planes</Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Recordatorio al dueño: su plan de Kinflow se renueva en 5 días o menos (pago manual). */
export function RenewalBanner() {
  const { currentTenant, currentUser } = useAuth();
  if (currentUser?.role !== "admin") return null;
  const sub = subscriptionOf(currentTenant);
  if (sub.status !== "active" || !sub.nextChargeOn) return null;
  const today = toDateKey(new Date());
  const days = Math.round((new Date(`${sub.nextChargeOn}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86_400_000);
  if (days < 0 || days > 5) return null;
  const annual = sub.billingPeriod === "annual";
  const plan = PLANS[sub.plan] ?? PLANS.pro;
  return (
    <div className="mb-6 rounded-lg border p-4" style={{ borderColor: "color-mix(in srgb, var(--brand) 45%, transparent)", backgroundColor: "color-mix(in srgb, var(--brand) 10%, transparent)" }}>
      <div className="flex items-start gap-3">
        <Clock className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.5} style={{ color: "var(--brand)" }} />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="font-medium">
            Tu plan {annual ? "anual " : ""}de Kinflow se renueva {days === 0 ? "hoy" : days === 1 ? "mañana" : `el ${formatDate(sub.nextChargeOn)}`}
          </div>
          <p className="text-sm text-muted-foreground">
            Plan {plan.name} {annual ? "anual" : "mensual"}. Puedes hacer la transferencia o el Bizum como siempre. Si tienes
            alguna duda, escríbeme.
          </p>
          <PaymentInfoBox />
          <SupportContact compact boxName={currentTenant?.name} message={`Hola, soy de ${currentTenant?.name ?? `mi ${currentTerms().place}`}. Te escribo por la renovación de Kinflow.`} />
        </div>
      </div>
    </div>
  );
}

const OVER_KEY = "kinflow:over-plan-hidden";

/**
 * En la prueba (plan Pro) no se corta nada, pero si el box pasa de los socios que entran en el Pro,
 * se avisa que al terminar la prueba le corresponde el plan Business. Se puede cerrar por unos días.
 */
export function PlanLimitBanner() {
  const { currentTenant, currentUser } = useAuth();
  const [hidden, setHidden] = useState(() => {
    try {
      const until = Number(window.localStorage.getItem(OVER_KEY) ?? 0);
      return until > Date.now();
    } catch {
      return false;
    }
  });
  if (currentUser?.role !== "admin" || hidden) return null;
  const over = overPlanInTrial(currentTenant);
  if (!over) return null;
  const close = () => {
    try {
      window.localStorage.setItem(OVER_KEY, String(Date.now() + 3 * 86_400_000));
    } catch {
      /* sin almacenamiento: se oculta hasta recargar */
    }
    setHidden(true);
  };
  return (
    <div className="mb-6 rounded-lg border p-4" style={{ borderColor: "color-mix(in srgb, var(--brand) 45%, transparent)", backgroundColor: "color-mix(in srgb, var(--brand) 10%, transparent)" }}>
      <div className="flex items-start gap-3">
        <Users className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.5} style={{ color: "var(--brand)" }} />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="font-medium">Ya tienes {over.members} socios</div>
          <p className="text-sm text-muted-foreground">
            Durante la prueba puedes sumar todos los que quieras. El plan Pro llega hasta {over.max} socios: con más de{" "}
            {over.max}, al terminar la prueba te corresponde el plan Business ({PLANS.business.priceMonthly} €/mes), con socios
            y sedes sin límite.
          </p>
          <Button asChild size="sm" variant="ghost">
            <Link to="/configuracion" hash="plan">Ver planes</Link>
          </Button>
        </div>
        <button type="button" aria-label="Cerrar aviso" onClick={close} className="text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}

/** ¿Hay que mostrar la pantalla de bloqueo? */
export function usePlanBlocked(): boolean {
  const { currentTenant, isImpersonating } = useAuth();
  if (isImpersonating) return false;
  return isBlocked(subscriptionOf(currentTenant));
}

/** Pantalla cuando la prueba terminó o el box está bloqueado. */
export function BlockedScreen({ onLogout }: { onLogout: () => void }) {
  const { currentTenant, currentUser } = useAuth();
  const sub = subscriptionOf(currentTenant);
  const isOwner = currentUser?.role === "admin";
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
      <div className="w-full max-w-xl space-y-5 text-center">
        <Lock className="mx-auto h-10 w-10" strokeWidth={1.5} style={{ color: "var(--brand)" }} />
        {isOwner ? (
          <>
            <div>
              <h1 className="text-xl font-semibold">
                {sub.status === "trial" ? "Tu prueba gratis terminó" : `Tu ${currentTerms().place} está pausado en Kinflow`}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Tus datos están guardados y no se pierde nada. Para volver a usar la app, elige un plan y escríbeme:
                lo activo en el momento.
              </p>
            </div>
            <div className="grid gap-3 text-left sm:grid-cols-3">
              {Object.values(PLANS).map((p) => (
                <div key={p.id} className="rounded-lg border border-border bg-card p-3">
                  <div className="flex items-baseline justify-between">
                    <span className="font-semibold">{p.name}</span>
                    <span className="text-xs text-muted-foreground">{p.priceMonthly} €/mes</span>
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {p.highlights.slice(0, 4).map((h) => <li key={h}>· {h}</li>)}
                  </ul>
                </div>
              ))}
            </div>
            <SupportContact
              className="justify-center"
              boxName={currentTenant?.name}
              message={`Hola, soy de ${currentTenant?.name ?? `mi ${currentTerms().place}`} y quiero activar un plan de Kinflow.`}
            />
          </>
        ) : (
          <div>
            <h1 className="text-xl font-semibold">La app de {currentTenant?.name ?? `tu ${currentTerms().place}`} no está disponible</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Por el momento no se puede usar. Consulta en recepción del {currentTerms().place}.
            </p>
          </div>
        )}
        <Button variant="ghost" onClick={onLogout}>Cerrar sesión</Button>
      </div>
    </div>
  );
}
