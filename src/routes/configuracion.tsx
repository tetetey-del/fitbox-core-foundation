import { createFileRoute } from "@tanstack/react-router";
import { DAY_LABELS_LONG } from "@/lib/date";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RoleGate } from "@/components/RoleGate";
import { useAuth } from "@/contexts/AuthContext";
import { tenantsRepo } from "@/lib/storage/repositories/tenants.repo";
import { membershipPlansRepo } from "@/lib/storage/repositories/membershipPlans.repo";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { clearAll } from "@/lib/storage/db";
import type { CurrencyCode, MembershipPlan, PlanType, WodVisibility } from "@/types";
import { CURRENCY_LABEL, WOD_VISIBILITY_LABEL, type PlanDurationUnit } from "@/types";
import { durationFields, isWeeklyPlan, planDuration, planDurationLabel, planDurationPlain, planKindLabel } from "@/lib/planDuration";
import { currencySymbol, formatPlanPrice } from "@/lib/format";
import { notifyDataChanged, useDataVersion } from "@/lib/data-bus";
import { DataSection } from "@/components/config/DataSection";
import { AppearanceSection } from "@/components/config/AppearanceSection";
import { AppLinkSection } from "@/components/config/AppLinkSection";
import { ModulesSection } from "@/components/config/ModulesSection";
import { NumberInput } from "@/components/ui/number-input";
import { PlanSection } from "@/components/plan/PlanSection";
import { ProBadge } from "@/components/plan/UpgradeDialog";
import { planAllows } from "@/lib/plans";
import { isFixedMode } from "@/lib/services/fixedSlots.service";
import { LocationsSection } from "@/components/config/LocationsSection";
import { PLACE_WORDS, placeTerms, useTerms, type PlaceWord } from "@/lib/placeTerms";


export const Route = createFileRoute("/configuracion")({ component: ConfigPage });

function ConfigPage() {
  const { currentTenant, refresh, logout } = useAuth();
  useDataVersion();
  const [name, setName] = useState(currentTenant?.name ?? "");
  const [cancellationWindow, setCancellationWindow] = useState(
    currentTenant?.settings?.cancellationWindowHours ?? 1,
  );
  const [bookingWindow, setBookingWindow] = useState(currentTenant?.settings?.bookingWindowDays ?? 0);
  const [bookingMode, setBookingMode] = useState<"rolling" | "weekly">(currentTenant?.settings?.bookingMode ?? "rolling");
  const [openWeekday, setOpenWeekday] = useState<number>(currentTenant?.settings?.bookingOpenWeekday ?? 5);
  const [attendanceMode, setAttendanceMode] = useState<"bookings" | "fixed">(currentTenant?.settings?.attendanceMode ?? "bookings");
  const canFixed = planAllows(currentTenant, "fixedSlots");
  const [multiPerDay, setMultiPerDay] = useState(currentTenant?.settings?.multipleBookingsPerDay ?? false);
  const [lateCancel, setLateCancel] = useState<"charge" | "block">(currentTenant?.settings?.lateCancelPolicy ?? "charge");
  const [waitlistMode, setWaitlistMode] = useState<"auto" | "offer">(currentTenant?.settings?.waitlistMode ?? "auto");
  const [offerMinutes, setOfferMinutes] = useState<number>(currentTenant?.settings?.waitlistOfferMinutes ?? 15);
  const [placeWord, setPlaceWord] = useState<PlaceWord>(placeTerms(currentTenant).word);
  const t = useTerms();
  const [currency, setCurrency] = useState<CurrencyCode>(currentTenant?.settings?.currency ?? "EUR");
  const [wodVisibility, setWodVisibility] = useState<WodVisibility>(
    currentTenant?.settings?.wodVisibility ?? "visible",
  );

  // El box se carga después del primer render: sincroniza el formulario cuando llega
  // (si no, el nombre aparecía vacío y al guardar se pisaban los datos).
  useEffect(() => {
    if (!currentTenant) return;
    setName(currentTenant.name);
    setCancellationWindow(currentTenant.settings?.cancellationWindowHours ?? 1);
    setBookingWindow(currentTenant.settings?.bookingWindowDays ?? 0);
    setBookingMode(currentTenant.settings?.bookingMode ?? "rolling");
    setOpenWeekday(currentTenant.settings?.bookingOpenWeekday ?? 5);
    setAttendanceMode(currentTenant.settings?.attendanceMode ?? "bookings");
    setMultiPerDay(currentTenant.settings?.multipleBookingsPerDay ?? false);
    setWaitlistMode(currentTenant.settings?.waitlistMode ?? "auto");
    setLateCancel(currentTenant.settings?.lateCancelPolicy ?? "charge");
    setOfferMinutes(currentTenant.settings?.waitlistOfferMinutes ?? 15);
    setCurrency(currentTenant.settings?.currency ?? "EUR");
    setWodVisibility(currentTenant.settings?.wodVisibility ?? "visible");
    setPlaceWord(placeTerms(currentTenant).word);
  }, [currentTenant]);

  const save = () => {
    if (!currentTenant) return;
    tenantsRepo.update(currentTenant.id, {
      name,
      settings: {
        ...currentTenant.settings,
        cancellationWindowHours: cancellationWindow,
        bookingWindowDays: Math.max(0, Math.floor(bookingWindow || 0)),
        bookingMode,
        bookingOpenWeekday: openWeekday,
        attendanceMode,
        multipleBookingsPerDay: multiPerDay,
        waitlistMode,
        waitlistOfferMinutes: offerMinutes,
        lateCancelPolicy: lateCancel,
        currency,
        wodVisibility,
        placeWord,
      },
    });
    toast.success("Configuración guardada");
    refresh();
  };

  const handleReset = () => {
    clearAll();
    logout();
  };

  return (
    <AppLayout>
      <PageHeader help="configuracion" title="Configuración" description={`Ajustes del ${t.place}, apariencia, módulos y datos.`} />

      <RoleGate
        allowed={["admin"]}
        fallback={
          <p className="text-sm text-muted-foreground">
            Solo el admin del {t.place} puede modificar la configuración.
          </p>
        }
      >
        <div className="grid grid-cols-1 gap-8 max-w-3xl">
          <section className="space-y-4 rounded-lg border border-border bg-card p-6">
            <div>
              <h2 className="text-base font-semibold">Datos del {t.place}</h2>
              <p className="text-sm text-muted-foreground">Nombre y reglas básicas.</p>
            </div>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Nombre</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">¿Cómo lo llamas?</Label>
                <Select value={placeWord} onValueChange={(v) => setPlaceWord(v as PlaceWord)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PLACE_WORDS.map((w) => (
                      <SelectItem key={w.id} value={w.id}>{w.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  La app usa esta palabra en todos lados ({PLACE_WORDS.find((w) => w.id === placeWord)?.example}).
                </p>
              </div>
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">¿Cómo se organizan las clases?</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([
                    { id: "bookings", title: "Con reservas", desc: "Cada socio reserva sus clases desde la app (con créditos o pase libre)." },
                    { id: "fixed", title: "Turnos fijos", desc: "Cada socio tiene sus días y horarios fijos (ej. martes y jueves a las 19). No se reserva nada." },
                  ] as const).map((o) => {
                    const disabled = o.id === "fixed" && !canFixed;
                    const active = attendanceMode === o.id;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        disabled={disabled}
                        aria-pressed={active}
                        onClick={() => setAttendanceMode(o.id)}
                        className={`rounded-md border p-3 text-left transition-colors disabled:opacity-60 ${
                          active ? "border-[var(--brand)] bg-[color-mix(in_srgb,var(--brand)_10%,transparent)]" : "border-border hover:border-foreground/40"
                        }`}
                      >
                        <div className="flex items-center gap-2 text-sm font-medium">
                          {o.title}
                          {disabled && <ProBadge />}
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">{o.desc}</div>
                      </button>
                    );
                  })}
                </div>
                {attendanceMode === "fixed" && (
                  <p className="text-xs text-muted-foreground">
                    Los socios no ven Reservas: ven su plan, sus días y horarios y cuándo vence. Los turnos se eligen al asignar el plan
                    (en la ficha del socio), y el coach ve en cada clase quién tiene turno ahí para pasar asistencia.
                  </p>
                )}
              </div>
              {attendanceMode === "bookings" && (
                <>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Cancelar sin cargo hasta (horas antes de la clase)
                </Label>
                <NumberInput
                  min={0}
                  value={cancellationWindow}
                  onChange={(e) => setCancellationWindow(Number(e.target.value))}
                />
                <Select value={lateCancel} onValueChange={(v) => setLateCancel(v as "charge" | "block")}>
                  <SelectTrigger aria-label="Si cancelan con menos antelación"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="charge">Con menos antelación pueden cancelar, pero se les descuenta la clase</SelectItem>
                    <SelectItem value="block">Con menos antelación ya no pueden cancelar</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {lateCancel === "charge"
                    ? "Su lugar pasa a la lista de espera, así la clase no queda con un hueco."
                    : "Tienen que avisarte, y tú los quitas desde la clase: su lugar pasa solo a la lista de espera."}{" "}
                  Si la lista de espera le da el lugar a alguien cuando ya falta menos, puede cancelar sin que se le descuente.
                </p>
              </div>
              <div className="flex items-start justify-between gap-4 rounded-md border border-border p-3">
                <div className="space-y-1">
                  <Label htmlFor="multi-per-day" className="text-sm">Más de una clase por día</Label>
                  <p className="text-xs text-muted-foreground">
                    {multiPerDay
                      ? "Los socios pueden reservar varias clases de la misma actividad el mismo día (por ejemplo, CrossFit a las 9 y a las 19)."
                      : "Cada socio puede reservar una sola clase por actividad y día. Sí puede ir a actividades distintas el mismo día."}
                  </p>
                </div>
                <Switch id="multi-per-day" checked={multiPerDay} onCheckedChange={setMultiPerDay} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Cuándo pueden reservar los socios</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([
                    ["rolling", "Hasta X días antes", "Cada día se abre un día más."],
                    ["weekly", "Por semana", "La semana siguiente se abre entera un día fijo."],
                  ] as const).map(([v, title, sub]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setBookingMode(v)}
                      className={`rounded-md border p-3 text-left text-sm transition-colors ${bookingMode === v ? "border-[var(--brand)] bg-[color-mix(in_srgb,var(--brand)_10%,transparent)]" : "border-border hover:bg-muted/40"}`}
                    >
                      <div className="font-medium">{title}</div>
                      <div className="text-xs text-muted-foreground">{sub}</div>
                    </button>
                  ))}
                </div>
              </div>
              {bookingMode === "weekly" ? (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">La semana siguiente se abre el</Label>
                <Select value={String(openWeekday)} onValueChange={(v) => setOpenWeekday(Number(v))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DAY_LABELS_LONG.map((d, i) => (
                      <SelectItem key={i} value={String(i)}>{d}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  El {DAY_LABELS_LONG[openWeekday].toLowerCase()} desde las 00:00 se abren todas las clases de lunes a domingo de la semana siguiente, y a los socios les llega un aviso. Hasta entonces solo pueden reservar lo que queda de la semana actual. Los coaches solo pueden apuntar a alguien en las clases del día; tú, en cualquier fecha.
                </p>
              </div>
              ) : (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Los socios pueden reservar con hasta (días de antelación)
                </Label>
                <NumberInput
                  min={0}
                  value={bookingWindow}
                  onChange={(e) => setBookingWindow(Number(e.target.value))}
                />
                <p className="text-xs text-muted-foreground">
                  {bookingWindow > 0
                    ? `Cuenta el día de hoy: con ${bookingWindow}, un lunes pueden reservar ${
                        ["", "solo el lunes", "lunes y martes", "de lunes a miércoles", "de lunes a jueves", "de lunes a viernes", "de lunes a sábado", "toda la semana"][Math.min(bookingWindow, 7)]
                      }. Los coaches solo pueden apuntar a alguien en las clases del día; tú, en cualquier fecha.`
                    : "0 = sin límite: pueden reservar cualquier clase publicada."}
                </p>
              </div>
              )}
                </>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Cuando se libera un lugar (lista de espera)</Label>
                <Select value={waitlistMode} onValueChange={(v) => setWaitlistMode(v as "auto" | "offer")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Se apunta sola la primera de la lista</SelectItem>
                    <SelectItem value="offer">Se le ofrece y tiene que confirmarlo</SelectItem>
                  </SelectContent>
                </Select>
                {waitlistMode === "offer" && (
                  <Select value={String(offerMinutes)} onValueChange={(v) => setOfferMinutes(Number(v))}>
                    <SelectTrigger aria-label="Tiempo para confirmar"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="15">Tiene 15 minutos para confirmarlo</SelectItem>
                      <SelectItem value="30">Tiene 30 minutos para confirmarlo</SelectItem>
                      <SelectItem value="60">Tiene 1 hora para confirmarlo</SelectItem>
                    </SelectContent>
                  </Select>
                )}
                <p className="text-xs text-muted-foreground">
                  {waitlistMode === "auto"
                    ? "Queda reservada, se le descuenta la clase y le llega un aviso. Si al final no puede ir, cancela sin que se le descuente, aunque falte poco."
                    : "Le llega un aviso y el lugar le queda guardado ese tiempo. Si no lo confirma, pasa a la siguiente de la lista."}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Moneda</Label>
                <Select value={currency} onValueChange={(v) => setCurrency(v as CurrencyCode)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CURRENCY_LABEL) as CurrencyCode[]).map((c) => (
                      <SelectItem key={c} value={c}>{CURRENCY_LABEL[c]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">{t.Wod}</Label>
                <Select value={wodVisibility} onValueChange={(v) => setWodVisibility(v as WodVisibility)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(WOD_VISIBILITY_LABEL) as WodVisibility[]).map((v) => (
                      <SelectItem key={v} value={v}>{WOD_VISIBILITY_LABEL[v]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Algunos prefieren no mostrar el {t.wod} antes para que nadie falte por el ejercicio que toca.
                </p>
              </div>
            </div>
            <Button onClick={save}>Guardar cambios</Button>
          </section>

          <LocationsSection />
          <PlansSection />
          <AppearanceSection />
          <AppLinkSection />
          <ModulesSection />
          <DataSection />

          {/* Plan de Kinflow y contacto de ayuda, después de los ajustes del gimnasio. */}
          <PlanSection />

          {/* Zona de peligro: al final de todo. */}
          <section className="space-y-4 rounded-lg border border-border bg-card p-6">
            <div>
              <h2 className="text-base font-semibold">Zona de peligro</h2>
              <p className="text-sm text-muted-foreground">
                Borrar los datos locales de este navegador.
              </p>
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" className="text-destructive hover:text-destructive">
                  Borrar todos los datos locales
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>¿Borrar todos los datos?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Se eliminarán todos los gimnasios, socios, reservas y PRs guardados en este navegador.
                    Esta acción no se puede deshacer.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction onClick={handleReset} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                    Borrar todo
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </section>
        </div>
      </RoleGate>
    </AppLayout>
  );
}

function PlansSection() {
  useDataVersion();
  const plans = membershipPlansRepo.list();
  const [editing, setEditing] = useState<MembershipPlan | null>(null);
  const [creating, setCreating] = useState(false);

  return (
    <section id="planes" className="scroll-mt-20 space-y-4 rounded-lg border border-border bg-card p-6">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-base font-semibold">Planes y precios</h2>
          <p className="text-sm text-muted-foreground">
            Catálogo de membresías que puedes asignar a los socios.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4 mr-2" strokeWidth={1.5} />
          Nuevo plan
        </Button>
      </div>

      <div className="rounded-md border border-border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead className="hidden sm:table-cell">Tipo</TableHead>
              <TableHead className="hidden sm:table-cell">Clases</TableHead>
              <TableHead className="hidden sm:table-cell">Duración</TableHead>
              <TableHead>Precio</TableHead>
              <TableHead className="hidden sm:table-cell">Estado</TableHead>
              <TableHead className="w-[100px] text-right">
                <span className="sr-only sm:not-sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {plans.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-sm text-muted-foreground py-8">
                  Todavía no hay planes definidos.
                </TableCell>
              </TableRow>
            )}
            {plans.map((p) => (
              <TableRow key={p.id} className={p.active ? "" : "opacity-60"}>
                <TableCell className="font-medium">
                  {p.name}
                  {/* En el celular, el resumen va debajo del nombre en lugar de en columnas */}
                  <div className="sm:hidden text-xs font-normal text-muted-foreground">
                    {planKindLabel(p)}
                    {" · "}
                    {planDurationLabel(p)}
                    {p.timesPerWeek ? ` · ${p.timesPerWeek} ${p.timesPerWeek === 1 ? "día" : "días"} por semana` : ""}
                    {p.maxBookingsPerWeek && !isWeeklyPlan(p) ? ` · máx. ${p.maxBookingsPerWeek} por semana` : ""}
                    {p.oncePerMember && " · 1 vez por persona"}
                    {p.includesPrograms && " · Con entreno personalizado"}
                    {!p.active && " · Archivado"}
                  </div>
                </TableCell>
                <TableCell className="hidden sm:table-cell text-muted-foreground">
                  {isWeeklyPlan(p) ? "Veces por semana" : p.type === "unlimited" ? "Ilimitado" : "Créditos"}
                </TableCell>
                <TableCell className="hidden sm:table-cell text-muted-foreground">
                  {p.type === "credits" ? p.creditsPerMonth : isWeeklyPlan(p) ? `${p.maxBookingsPerWeek}/semana` : "—"}
                  {p.maxBookingsPerWeek && p.type === "credits" ? <span className="block text-xs">máx. {p.maxBookingsPerWeek}/semana</span> : null}
                </TableCell>
                <TableCell className="hidden sm:table-cell text-muted-foreground">
                  {planDurationLabel(p)}
                </TableCell>
                <TableCell className="whitespace-nowrap">{formatPlanPrice(p.priceMonthly)}</TableCell>
                <TableCell className="hidden sm:table-cell">
                  {p.active ? (
                    <span className="text-xs text-emerald-400 font-medium">Activo</span>
                  ) : (
                    <span className="text-xs text-muted-foreground font-medium">Archivado</span>
                  )}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button size="icon" variant="ghost" onClick={() => setEditing(p)}>
                    <Pencil className="h-4 w-4" strokeWidth={1.5} />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => {
                      if (!confirm(`¿Archivar el plan "${p.name}"?`)) return;
                      membershipPlansRepo.update(p.id, { active: false });
                      toast.success("Plan archivado");
                      notifyDataChanged();
                    }}
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <PlanDialog
        open={creating || !!editing}
        onOpenChange={(o) => {
          if (!o) {
            setCreating(false);
            setEditing(null);
          }
        }}
        initial={editing}
      />
    </section>
  );
}

function PlanDialog({
  open,
  onOpenChange,
  initial,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: MembershipPlan | null;
}) {
  const { currentTenant } = useAuth();
  const [name, setName] = useState("");
  // "weekly" = veces por semana: por dentro es ilimitado con máximo de reservas por semana.
  const [type, setType] = useState<PlanType | "weekly">("unlimited");
  const [price, setPrice] = useState<number>(0);
  const [credits, setCredits] = useState<number>(8);
  const [duration, setDuration] = useState<number>(1);
  const [unit, setUnit] = useState<PlanDurationUnit>("months");
  const [oncePerMember, setOncePerMember] = useState(false);
  const [includesPrograms, setIncludesPrograms] = useState(false);
  const [active, setActive] = useState(true);
  // Turnos fijos: el plan dice cuántos días por semana (no hay créditos).
  const fixed = isFixedMode(currentTenant);
  const [timesPerWeek, setTimesPerWeek] = useState<number>(2);
  // Reservas: máximo de clases por semana que puede reservar el socio por su cuenta (0 = sin límite).
  const [maxPerWeek, setMaxPerWeek] = useState<number>(0);

  useEffect(() => {
    if (open) {
      setName(initial?.name ?? "");
      setType(initial && isWeeklyPlan(initial) ? "weekly" : (initial?.type ?? "unlimited"));
      setPrice(initial?.priceMonthly ?? 0);
      setCredits(initial?.creditsPerMonth ?? 8);
      const d = planDuration(initial ?? {});
      setDuration(d.count);
      setUnit(d.unit);
      setOncePerMember(initial?.oncePerMember ?? false);
      setIncludesPrograms(initial?.includesPrograms ?? false);
      setActive(initial?.active ?? true);
      setTimesPerWeek(initial?.timesPerWeek ?? 2);
      setMaxPerWeek(initial?.maxBookingsPerWeek ?? 0);
    }
  }, [open, initial]);

  const submit = () => {
    if (!currentTenant) return;
    if (!name.trim()) return toast.error("El nombre es obligatorio");
    if (price < 0) return toast.error("El precio no puede ser negativo");
    if (type === "credits" && credits <= 0)
      return toast.error("Los créditos deben ser mayores que 0");

    if (type === "weekly" && !(maxPerWeek > 0)) return toast.error("Indica cuántas veces por semana");
    const realType: PlanType = fixed || type === "weekly" ? "unlimited" : type;
    const payload = {
      name: name.trim(),
      priceMonthly: Number(price),
      type: realType,
      creditsPerMonth: realType === "credits" ? Number(credits) : undefined,
      // Duración en días, semanas o meses (por ejemplo, un bono de 10 clases por 30 días).
      ...durationFields(unit, duration),
      ...(fixed ? { timesPerWeek: Math.max(0, Math.floor(timesPerWeek || 0)) || undefined } : {}),
      ...(!fixed ? { maxBookingsPerWeek: Math.max(0, Math.floor(maxPerWeek || 0)) || undefined } : {}),
      oncePerMember,
      includesPrograms,
      active,
    };

    if (initial) {
      membershipPlansRepo.update(initial.id, payload);
      toast.success("Plan actualizado");
    } else {
      membershipPlansRepo.create({ ...payload, tenantId: currentTenant.id });
      toast.success("Plan creado");
    }
    notifyDataChanged();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{initial ? "Editar plan" : "Nuevo plan"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Nombre</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {fixed ? (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Días por semana</Label>
                <NumberInput min={0} max={7} value={timesPerWeek} onChange={(e) => setTimesPerWeek(Number(e.target.value))} />
              </div>
            ) : (
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Tipo</Label>
              <Select
                value={type}
                onValueChange={(v) => {
                  setType(v as PlanType | "weekly");
                  if (v === "weekly" && !(maxPerWeek > 0)) setMaxPerWeek(2);
                }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unlimited">Ilimitado</SelectItem>
                  <SelectItem value="credits">Créditos (bono de clases)</SelectItem>
                  <SelectItem value="weekly">Veces por semana</SelectItem>
                </SelectContent>
              </Select>
            </div>
            )}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Precio ({currencySymbol()})</Label>
              <NumberInput
                min={0}
                step="0.01"
                value={price}
                placeholder="0 = gratis"
                onChange={(e) => setPrice(Number(e.target.value))}
              />
            </div>
          </div>
          {fixed && (
            <p className="-mt-1 text-xs text-muted-foreground">
              Turnos fijos: al asignar este plan eliges sus {timesPerWeek || "…"} días y horarios. 0 = los que quiera.
            </p>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Duración</Label>
            <div className="grid grid-cols-2 gap-3">
              <NumberInput
                min={1}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
              />
              <Select value={unit} onValueChange={(v) => setUnit(v as PlanDurationUnit)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="days">{duration === 1 ? "Día" : "Días"}</SelectItem>
                  <SelectItem value="weeks">{duration === 1 ? "Semana" : "Semanas"}</SelectItem>
                  <SelectItem value="months">{duration === 1 ? "Mes" : "Meses"}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="text-xs text-muted-foreground">
              Vence {planDurationPlain(durationFields(unit, duration))} después de asignarlo.
            </p>
          </div>
          {!fixed && type === "credits" && (
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Clases incluidas</Label>
              <NumberInput
                min={1}
                value={credits}
                onChange={(e) => setCredits(Number(e.target.value))}
              />
            </div>
          )}
          {!fixed && (
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">
                {type === "weekly" ? "Veces por semana" : "Máximo de reservas por semana"}
              </Label>
              <NumberInput
                min={type === "weekly" ? 1 : 0}
                max={14}
                value={maxPerWeek}
                placeholder="0 = sin límite"
                onChange={(e) => setMaxPerWeek(Number(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">
                {type === "weekly"
                  ? `Sin contar clases: pueden venir hasta ${maxPerWeek || "…"} ${maxPerWeek === 1 ? "vez" : "veces"} por semana (de lunes a domingo) mientras dure el plan. Tú y los coaches podéis apuntarlos igual si queréis.`
                  : maxPerWeek > 0
                  ? `Pueden reservar hasta ${maxPerWeek} ${maxPerWeek === 1 ? "clase" : "clases"} por semana (de lunes a domingo). Tú y los coaches podéis apuntarlos igual si queréis.`
                  : "0 = sin límite: pueden reservar las veces que quieran mientras tengan clases."}
              </p>
            </div>
          )}
          <div className="flex items-center gap-2 pt-1">
            <Switch id="once" checked={oncePerMember} onCheckedChange={setOncePerMember} />
            <Label htmlFor="once" className="text-sm font-normal">
              Solo una vez por persona (por ejemplo, clase de prueba)
            </Label>
          </div>
          <div className="flex items-start gap-2 pt-1">
            <Switch id="programs" checked={includesPrograms} onCheckedChange={setIncludesPrograms} />
            <Label htmlFor="programs" className="text-sm font-normal">
              Incluye entreno personalizado
              <span className="block text-xs text-muted-foreground">
                Los socios con este plan ven Rutinas y se les pueden asignar (por ejemplo, un plan Premium).
              </span>
            </Label>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Switch id="active" checked={active} onCheckedChange={setActive} />
            <Label htmlFor="active" className="text-sm font-normal">Plan activo</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={submit}>{initial ? "Guardar" : "Crear"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
