import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, Repeat } from "lucide-react";
import { useRequireModule } from "@/hooks/useRequireModule";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClosedDaysManager } from "@/components/classes/manage/ClosedDaysManager";
import { useAuth } from "@/contexts/AuthContext";
import { planAllows } from "@/lib/plans";
import { ProBadge } from "@/components/plan/UpgradeDialog";
import { useDataVersion } from "@/lib/data-bus";
import { classTemplatesRepo } from "@/lib/storage/repositories/classTemplates.repo";
import type { ClassTemplate } from "@/types";
import { WodEditor } from "@/components/wods/WodEditor";
import { WodCycleManager } from "@/components/wods/WodCycleManager";
import { TemplatesTable } from "@/components/classes/manage/TemplatesTable";
import { TemplateFormDialog } from "@/components/classes/manage/TemplateFormDialog";
import { RecurringSessionsDialog } from "@/components/classes/manage/RecurringSessionsDialog";
import { UpcomingSessionsList } from "@/components/classes/manage/UpcomingSessionsList";
import { currentTerms } from "@/lib/placeTerms";

export const Route = createFileRoute("/clases")({ component: ClasesPage });

function ClasesPage() {
  useRequireModule("reservas");
  const { currentUser, tenantUsers } = useAuth();
  const navigate = useNavigate();
  useDataVersion();

  useEffect(() => {
    if (currentUser && currentUser.role !== "admin" && currentUser.role !== "coach") {
      navigate({ to: "/dashboard" });
    }
  }, [currentUser, navigate]);

  const templates = classTemplatesRepo.list();
  const coaches = tenantUsers.filter((u) => u.role === "coach" || u.role === "admin");

  // Se puede abrir directo en una pestaña con #sesiones o #wod (por ejemplo, desde "Primeros pasos").
  // El coach solo ve las sesiones y el WOD: crear, generar o quitar clases es del dueño.
  const isAdmin = currentUser?.role === "admin";
  const [tab, setTab] = useState<string>("plantillas");
  useEffect(() => {
    const h = window.location.hash.replace("#", "");
    if (h === "wod" || h === "sesiones" || h === "cerrados") setTab(h);
    else if (currentUser && currentUser.role !== "admin") setTab("sesiones");
  }, [currentUser]);
  const [editing, setEditing] = useState<ClassTemplate | null>(null);
  const [creating, setCreating] = useState(false);
  const [generating, setGenerating] = useState(false);

  return (
    <AppLayout>
      <PageHeader
        help={isAdmin ? "clases" : "coach-entreno"}
        title="Clases"
        description={
          isAdmin
            ? "Gestiona las plantillas de clase y programa sesiones recurrentes."
            : `Consulta las próximas sesiones y publica el ${currentTerms().wod}.`
        }
      />

      <Tabs value={tab} onValueChange={setTab} className="space-y-6">
        <TabsList className="max-w-full justify-start overflow-x-auto">
          {isAdmin && <TabsTrigger value="plantillas">Plantillas</TabsTrigger>}
          <TabsTrigger value="sesiones">Sesiones próximas</TabsTrigger>
          <TabsTrigger value="wod">{currentTerms().Wod}</TabsTrigger>
          {isAdmin && <TabsTrigger value="cerrados">Días cerrados</TabsTrigger>}
        </TabsList>

        {isAdmin && <TabsContent value="plantillas" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {templates.length} plantilla{templates.length === 1 ? "" : "s"} definida
              {templates.length === 1 ? "" : "s"}.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setGenerating(true)}>
                <Repeat className="h-4 w-4 mr-2" strokeWidth={1.5} />
                Generar sesiones
              </Button>
              <Button onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4 mr-2" strokeWidth={1.5} />
                Nueva plantilla
              </Button>
            </div>
          </div>

          <TemplatesTable
            templates={templates}
            coaches={coaches}
            onEdit={(t) => setEditing(t)}
          />
        </TabsContent>}

        <TabsContent value="sesiones">
          <UpcomingSessionsList templates={templates} coaches={coaches} />
        </TabsContent>

        <TabsContent value="wod">
          <WodTabs />
        </TabsContent>

        {isAdmin && (
          <TabsContent value="cerrados">
            <ClosedDaysManager templates={templates} coaches={coaches} />
          </TabsContent>
        )}
      </Tabs>

      {isAdmin && <><TemplateFormDialog
        open={creating || !!editing}
        onOpenChange={(o) => {
          if (!o) {
            setCreating(false);
            setEditing(null);
          }
        }}
        initial={editing}
        coaches={coaches}
      />

      <RecurringSessionsDialog
        open={generating}
        onOpenChange={setGenerating}
        templates={templates}
        coaches={coaches}
      />
      </>}
    </AppLayout>
  );
}


/** WOD: día por día o ciclo de programación que se repite. */
function WodTabs() {
  const { currentTenant } = useAuth();
  const cycles = planAllows(currentTenant, "wodCycles");
  return (
    <Tabs defaultValue="dia" className="max-w-3xl space-y-4">
      <TabsList>
        <TabsTrigger value="dia">{currentTerms().wodShort} por día</TabsTrigger>
        <TabsTrigger value="ciclo">Ciclo de programación</TabsTrigger>
      </TabsList>
      <TabsContent value="dia">
        <div className="rounded-lg border border-border bg-card p-5">
          <WodEditor />
        </div>
      </TabsContent>
      <TabsContent value="ciclo">
        <div className="rounded-lg border border-border bg-card p-5">
          {cycles ? (
            <WodCycleManager />
          ) : (
            <div className="space-y-1">
              <h3 className="flex items-center gap-2 text-sm font-semibold">Ciclo de programación <ProBadge /></h3>
              <p className="text-sm text-muted-foreground">
                Con el plan Pro armas la programación una vez (por ejemplo, 12 semanas) y se repite sola.
              </p>
            </div>
          )}
        </div>
      </TabsContent>
    </Tabs>
  );
}
