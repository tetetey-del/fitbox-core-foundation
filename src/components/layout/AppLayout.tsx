import { useEffect, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { AlertOctagon, HelpCircle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { MobileNav } from "./MobileNav";
import { ImpersonationBanner } from "./ImpersonationBanner";
import { CompleteProfileBanner } from "./CompleteProfileBanner";
import { OfferBanner } from "./OfferBanner";
import { PushPrompt } from "@/components/member/PushControls";
import { registerServiceWorker, syncPush } from "@/lib/cloud/push";
import { Button } from "@/components/ui/button";
import { scanExpiringMembershipsForTenant } from "@/lib/services/notifications.service";
import { syncCycleWods } from "@/lib/services/wodCycle.service";
import { notifyDataChanged } from "@/lib/data-bus";
import { BlockedScreen, PlanLimitBanner, RenewalBanner, TrialBanner, usePlanBlocked } from "@/components/plan/PlanGate";
import { currentTerms } from "@/lib/placeTerms";
import { consumeLogoutTarget, logoutDestination } from "@/lib/demoReturn";

// El ciclo de programación se pone al día una vez por carga y por box.
const cycleSynced = new Set<string>();

export function AppLayout({ children }: { children: ReactNode }) {
  const { ready, session, currentTenant, isImpersonating, logout } = useAuth();
  const navigate = useNavigate();
  const planBlocked = usePlanBlocked();

  useEffect(() => {
    if (ready && !session) navigate({ to: consumeLogoutTarget() });
  }, [ready, session, navigate]);

  // Service worker para las notificaciones push (solo boxes reales).
  useEffect(() => {
    if (session?.cloud) registerServiceWorker();
  }, [session?.cloud]);

  // Avisos al móvil: cada vez que se abre (o se vuelve a) la app, re-guarda la suscripción en el
  // servidor por si la perdió. No pide permiso ni muestra nada.
  useEffect(() => {
    if (!session?.cloud || !session.userId || isImpersonating) return;
    void syncPush();
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncPush();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [session?.cloud, session?.userId, session?.tenantId, isImpersonating]);

  // Recordatorios de cuota: en la demo los genera la app; en los boxes reales, el servidor.
  useEffect(() => {
    if (currentTenant?.id && !session?.cloud && scanExpiringMembershipsForTenant(currentTenant.id) > 0) notifyDataChanged();
  }, [currentTenant?.id, session?.cloud]);

  // Staff: deja puestos los WODs del ciclo de programación de las próximas semanas.
  useEffect(() => {
    if (!ready || !session || session.role === "member" || cycleSynced.has(session.tenantId)) return;
    cycleSynced.add(session.tenantId);
    try {
      if (syncCycleWods() > 0) notifyDataChanged();
    } catch {
      /* nada */
    }
  }, [ready, session]);

  if (!ready) return <div className="min-h-dvh bg-background" />;
  if (!session || !currentTenant) return null;

  if (currentTenant.status === "suspended" && !isImpersonating) {
    return (
      <div className="min-h-dvh bg-background text-foreground flex items-center justify-center p-6">
        <div className="max-w-md text-center">
          <AlertOctagon className="h-10 w-10 mx-auto text-destructive" strokeWidth={1.5} />
          <h1 className="mt-4 text-xl font-semibold">{currentTerms().Place} suspendido</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {currentTenant.name} está temporalmente desactivado por la plataforma.
            Contacta con soporte para más información.
          </p>
          <Button className="mt-6" variant="outline" onClick={() => { const to = logoutDestination(); logout(); navigate({ to }); }}>
            Cerrar sesión
          </Button>
        </div>
      </div>
    );
  }

  if (planBlocked) {
    return <BlockedScreen onLogout={() => { const to = logoutDestination(); logout(); navigate({ to }); }} />;
  }

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground pt-[env(safe-area-inset-top)]">
      <ImpersonationBanner />
      <div className="flex flex-1 min-h-0">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <Header />
          <main className="flex-1 p-4 sm:p-6 md:p-8 pb-24 md:pb-8">
            <TrialBanner />
            <RenewalBanner />
            <PlanLimitBanner />
            <OfferBanner />
            <PushPrompt />
            <CompleteProfileBanner />
            {children}
          </main>
          <MobileNav />
        </div>
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  children,
  help,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
  /** Sección de la Ayuda que explica esta pantalla: muestra un "?" al lado del título. */
  help?: string;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
          {title}
          {help && (
            <Link
              to="/ayuda"
              hash={help}
              aria-label="Ayuda sobre esta pantalla"
              title="Ayuda sobre esta pantalla"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:text-foreground print:hidden"
            >
              <HelpCircle className="h-3.5 w-3.5" strokeWidth={2} />
            </Link>
          )}
        </h1>
        <span aria-hidden className="mt-2 block h-1 w-10 rounded-full" style={{ backgroundColor: "var(--brand)" }} />
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  );
}
