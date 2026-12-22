import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Bell, RefreshCw, Shield, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  isPlatformAdmin,
  listPlatformAlerts,
  listPlatformBoxes,
  deletePayment,
  getPlatformPaymentInfo,
  savePlatformPaymentInfo,
  type PaymentInfo,
  markPlatformAlertsRead,
  periodCharge,
  recordPayment,
  setBoxBilling,
  setBoxPlan,
  type PlatformAlert,
  type PlatformBox,
} from "@/lib/cloud/platform";
import { PLANS } from "@/lib/plans";
import { formatDate, toDateKey } from "@/lib/date";
import type { BillingPeriod, PlanId, SubscriptionStatus } from "@/types";

const PERIOD_LABEL: Record<BillingPeriod, string> = { monthly: "Mensual", annual: "Anual" };

/** Días que faltan para una fecha YYYY-MM-DD (negativo si ya pasó). */
function daysUntil(dateKey: string): number {
  const today = toDateKey(new Date());
  return Math.round((new Date(`${dateKey}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86_400_000);
}

export const Route = createFileRoute("/plataforma")({
  head: () => ({ meta: [{ title: "Plataforma — Kinflow" }, { name: "robots", content: "noindex" }] }),
  component: PlatformPage,
});

const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trial: "Prueba",
  active: "Activo (pagó)",
  blocked: "Bloqueado",
};

/** Panel de Celeste: todos los boxes reales, su plan y su estado. */
function PlatformPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [boxes, setBoxes] = useState<PlatformBox[]>([]);
  const [loading, setLoading] = useState(false);
  const [alerts, setAlerts] = useState<PlatformAlert[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      setBoxes(await listPlatformBoxes());
      setAlerts(await listPlatformAlerts());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    isPlatformAdmin().then((ok) => {
      setAllowed(ok);
      if (ok) load();
    });
  }, []);

  if (allowed === null) return <div className="min-h-dvh bg-background" />;
  if (!allowed) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background p-6 text-center text-foreground">
        <div>
          <p className="text-sm text-muted-foreground">Esta página es solo para la plataforma. Inicia sesión con tu cuenta.</p>
          <Button asChild className="mt-4"><Link to="/login">Iniciar sesión</Link></Button>
        </div>
      </div>
    );
  }

  // Lo que ingresa por mes: un pago anual cuenta como lo que vale por mes (anual / 12).
  const monthly =
    Math.round(
      boxes
        .filter((b) => b.status === "active" && b.plan)
        .reduce((sum, b) => {
          const period = b.billingPeriod ?? "monthly";
          const c = periodCharge(PLANS[b.plan!].priceMonthly, b.priceOverride, b.discountPct, period);
          return sum + (period === "annual" ? c / 12 : c);
        }, 0) * 100,
    ) / 100;
  const counts = {
    total: boxes.length,
    trial: boxes.filter((b) => b.status === "trial" && !b.blocked).length,
    active: boxes.filter((b) => b.status === "active").length,
    blocked: boxes.filter((b) => b.blocked).length,
  };

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="flex h-14 items-center justify-between border-b border-border px-4 sm:px-6">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5" strokeWidth={1.5} />
          <span className="font-semibold">Plataforma Kinflow</span>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className="mr-2 h-4 w-4" strokeWidth={1.5} /> Actualizar
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link to="/dashboard"><ArrowLeft className="mr-2 h-4 w-4" strokeWidth={1.5} /> Mi box</Link>
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold">Boxes</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {counts.total} en total · {counts.trial} en prueba · {counts.active} activos · {counts.blocked} bloqueados.
            Cuando termina la prueba, el box sigue funcionando: si no contrata, lo pausas tú poniéndolo en "Bloqueado".
          </p>
          <p className="mt-1 text-sm">
            Cobro mensual de los boxes activos: <span className="font-semibold">{monthly.toLocaleString("es-ES")} €</span>
            <span className="text-muted-foreground"> (los anuales cuentan lo que valen por mes)</span>
          </p>
        </div>
        <AlertsPanel
          alerts={alerts}
          onRead={async () => {
            await markPlatformAlertsRead();
            setAlerts(await listPlatformAlerts());
          }}
        />
        <PaymentInfoPanel />
        <div className="space-y-3">
          {boxes.map((b) => <BoxRow key={b.id} box={b} onSaved={load} />)}
        </div>
      </main>
    </div>
  );
}

const DISCOUNTS = [
  { label: "Sin descuento", pct: null as number | null },
  { label: "-10 %", pct: 10 },
  { label: "-20 %", pct: 20 },
  { label: "-50 %", pct: 50 },
  { label: "Gratis", pct: 100 },
];

function BoxRow({ box, onSaved }: { box: PlatformBox; onSaved: () => void }) {
  const [plan, setPlan] = useState<PlanId>(box.plan ?? "pro");
  const [status, setStatus] = useState<SubscriptionStatus>(box.status ?? "trial");
  const [trialEnd, setTrialEnd] = useState(box.trialEndsAt ? box.trialEndsAt.slice(0, 10) : "");
  const [notes, setNotes] = useState(box.notes ?? "");
  const [price, setPrice] = useState(box.priceOverride !== null ? String(box.priceOverride) : "");
  const [discount, setDiscount] = useState(box.discountPct !== null ? String(box.discountPct) : "");
  const [discountNote, setDiscountNote] = useState(box.discountNote ?? "");
  const [addAmount, setAddAmount] = useState("14");
  const [addUnit, setAddUnit] = useState<"days" | "months">("days");
  const [period, setPeriod] = useState<BillingPeriod>(box.billingPeriod ?? "monthly");
  const [nextCharge, setNextCharge] = useState(box.nextChargeOn ?? "");
  const [saving, setSaving] = useState(false);

  // Cuando la fila se recarga (por ejemplo, después de registrar un pago), la fecha del próximo
  // cobro y la forma de pago se ponen al día. Si no, "Guardar" pisaba la fecha nueva con la vieja.
  useEffect(() => {
    setNextCharge(box.nextChargeOn ?? "");
    setPeriod(box.billingPeriod ?? "monthly");
  }, [box.nextChargeOn, box.billingPeriod]);

  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
  const dirty =
    plan !== (box.plan ?? "pro") ||
    status !== (box.status ?? "trial") ||
    trialEnd !== (box.trialEndsAt ? box.trialEndsAt.slice(0, 10) : "") ||
    notes !== (box.notes ?? "") ||
    num(price) !== box.priceOverride ||
    num(discount) !== box.discountPct ||
    discountNote !== (box.discountNote ?? "");
  const billingDirty = period !== (box.billingPeriod ?? "monthly") || nextCharge !== (box.nextChargeOn ?? "");

  const startedAt = box.trialStartedAt ?? box.createdAt;
  const endDate = trialEnd ? new Date(`${trialEnd}T23:59:00`) : null;
  const totalDays = endDate ? Math.round((endDate.getTime() - new Date(startedAt).getTime()) / 86_400_000) : null;
  const daysLeft = endDate ? Math.ceil((endDate.getTime() - Date.now()) / 86_400_000) : null;
  const isNew = Date.now() - new Date(box.createdAt).getTime() < 7 * 86_400_000;
  const listPrice = PLANS[plan].priceMonthly;
  const listPeriodPrice = periodCharge(listPrice, null, null, period);
  const charge = periodCharge(listPrice, num(price), num(discount), period);
  const chargeDays = box.status === "active" && box.nextChargeOn ? daysUntil(box.nextChargeOn) : null;

  const save = async () => {
    const p = num(price);
    const d = num(discount);
    if ((p !== null && (Number.isNaN(p) || p < 0)) || (d !== null && (Number.isNaN(d) || d < 0 || d > 100))) {
      toast.error("Revisa el precio y el descuento (de 0 a 100 %)");
      return;
    }
    setSaving(true);
    try {
      if (billingDirty) await setBoxBilling(box.id, period, nextCharge || null);
      if (!dirty) {
        toast.success(`${box.name}: guardado`);
        onSaved();
        return;
      }
      await setBoxPlan({
        tenantId: box.id,
        plan,
        status,
        // La prueba termina al final de ese día.
        trialEndsAt: endDate ? endDate.toISOString() : null,
        notes: notes.trim() || null,
        priceOverride: p,
        discountPct: d,
        discountNote: discountNote.trim() || null,
      });
      toast.success(`${box.name}: guardado`);
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  /** Suma días o meses a la prueba (desde el fin actual, o desde hoy si ya venció). */
  const extend = (amount: number, unit: "days" | "months") => {
    if (!amount || amount < 1) return;
    const current = endDate && endDate.getTime() > Date.now() ? new Date(endDate) : new Date();
    if (unit === "days") current.setDate(current.getDate() + amount);
    else current.setMonth(current.getMonth() + amount);
    setTrialEnd(toDateKey(current));
    setStatus("trial");
  };

  /** Prueba total de N días/meses contando desde que empezó. */
  const setTotal = (amount: number, unit: "days" | "months") => {
    if (!amount || amount < 1) return;
    const d = new Date(startedAt);
    if (unit === "days") d.setDate(d.getDate() + amount);
    else d.setMonth(d.getMonth() + amount);
    setTrialEnd(toDateKey(d));
    setStatus("trial");
  };

  return (
    <div className="space-y-4 rounded-lg border border-border bg-card p-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{box.name}</h3>
          {isNew && (
            <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={{ backgroundColor: "color-mix(in srgb, var(--brand) 20%, transparent)", color: "var(--brand)" }}>NUEVO</span>
          )}
          {box.blocked && (
            <span className="rounded border border-destructive/30 bg-destructive/20 px-1.5 py-0.5 text-[10px] font-medium text-destructive">BLOQUEADO</span>
          )}
          {!box.blocked && box.status === "trial" && box.trialEndsAt && new Date(box.trialEndsAt).getTime() < Date.now() && (
            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">PRUEBA VENCIDA · sigue funcionando</span>
          )}
          {chargeDays !== null && chargeDays < 0 && (
            <span className="rounded border border-destructive/30 bg-destructive/20 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
              COBRO ATRASADO · desde el {formatDate(box.nextChargeOn!)}
            </span>
          )}
          {chargeDays !== null && chargeDays >= 0 && chargeDays <= 5 && (
            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
              TOCA COBRAR {chargeDays === 0 ? "HOY" : chargeDays === 1 ? "MAÑANA" : `EN ${chargeDays} DÍAS`}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {box.ownerEmail ?? "sin dueño"} · /b/{box.slug} · {box.country === "ARS" ? "Argentina" : box.country === "EUR" ? "España/Europa" : box.country ?? ""}
        </p>
        <p className="text-xs text-muted-foreground">
          {box.members} socios · {box.coaches} coaches · {Math.max(1, box.locations)} sede{box.locations > 1 ? "s" : ""}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Plan</div>
          <Select value={plan} onValueChange={(v) => setPlan(v as PlanId)}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.values(PLANS).map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name} · {p.priceMonthly} €</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Estado</div>
          <Select value={status} onValueChange={(v) => setStatus(v as SubscriptionStatus)}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(STATUS_LABEL) as SubscriptionStatus[]).map((st) => (
                <SelectItem key={st} value={st}>{STATUS_LABEL[st]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Notas</div>
          <Input className="h-9" value={notes} placeholder="Ej. paga por transferencia" onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>

      {/* Prueba */}
      <div className="space-y-2 rounded-md border border-border p-3">
        <div className="text-sm font-medium">Prueba gratis</div>
        <p className="text-xs text-muted-foreground">
          Empezó el {formatDate(startedAt.slice(0, 10))}
          {endDate && (
            <>
              {" "}· termina el {formatDate(trialEnd)} ({totalDays} días en total)
              {status === "trial" && daysLeft !== null && (daysLeft > 0 ? ` · quedan ${daysLeft} días` : " · vencida")}
            </>
          )}
          {!endDate && " · sin fecha de fin"}
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <div className="mb-1 text-xs text-muted-foreground">Termina el</div>
            <Input type="date" className="h-9 w-[160px]" value={trialEnd} onChange={(e) => { setTrialEnd(e.target.value); if (e.target.value) setStatus("trial"); }} />
          </div>
          <div>
            <div className="mb-1 text-xs text-muted-foreground">Cantidad</div>
            <Input type="number" min={1} className="h-9 w-[80px]" value={addAmount} onChange={(e) => setAddAmount(e.target.value)} />
          </div>
          <Select value={addUnit} onValueChange={(v) => setAddUnit(v as "days" | "months")}>
            <SelectTrigger className="h-9 w-[110px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="days">días</SelectItem>
              <SelectItem value="months">meses</SelectItem>
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" onClick={() => setTotal(Number(addAmount), addUnit)}>Prueba total de {addAmount || "…"} {addUnit === "days" ? "días" : "meses"}</Button>
          <Button size="sm" variant="outline" onClick={() => extend(Number(addAmount), addUnit)}>Sumar {addAmount || "…"} {addUnit === "days" ? "días" : "meses"}</Button>
        </div>
      </div>

      {/* Lo que paga */}
      <div className="space-y-2 rounded-md border border-border p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="text-sm font-medium">Lo que paga {period === "annual" ? "por año" : "por mes"}</div>
          <div className="text-sm">
            <span className="font-semibold">{charge === 0 ? "Gratis" : `${charge.toLocaleString("es-ES")} €`}</span>
            {charge !== listPeriodPrice && <span className="ml-2 text-xs text-muted-foreground line-through">{listPeriodPrice} €</span>}
            {period === "annual" && charge > 0 && (
              <span className="ml-2 text-xs text-muted-foreground">({(Math.round((charge / 12) * 100) / 100).toLocaleString("es-ES")} €/mes)</span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <div className="mb-1 text-xs text-muted-foreground">Precio propio (€/mes)</div>
            <Input type="number" min={0} step="0.01" className="h-9 w-[130px]" value={price} placeholder={`${listPrice}`} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div>
            <div className="mb-1 text-xs text-muted-foreground">Descuento (%)</div>
            <Input type="number" min={0} max={100} className="h-9 w-[100px]" value={discount} placeholder="0" onChange={(e) => setDiscount(e.target.value)} />
          </div>
          <div className="min-w-[160px] flex-1">
            <div className="mb-1 text-xs text-muted-foreground">Motivo</div>
            <Input className="h-9" value={discountNote} placeholder="Ej. amiga, piloto, primer año" onChange={(e) => setDiscountNote(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {DISCOUNTS.map((d) => (
            <Button key={d.label} size="sm" variant={num(discount) === d.pct ? "default" : "ghost"} className="h-7 px-2 text-xs" onClick={() => setDiscount(d.pct === null ? "" : String(d.pct))}>
              {d.label}
            </Button>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Solo lo ves tú: el box ve el precio de lista de su plan. El precio propio es por mes; en el anual se calcula 12 meses
          con un 20 % de descuento.
        </p>
      </div>

      <BillingBlock
        box={box}
        period={period}
        setPeriod={setPeriod}
        nextCharge={nextCharge}
        setNextCharge={setNextCharge}
        suggestedAmount={charge}
        onSaved={onSaved}
      />

      <div className="flex justify-end">
        <Button size="sm" onClick={save} disabled={(!dirty && !billingDirty) || saving}>
          {saving ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </div>
  );
}

/** Datos para que los boxes te paguen: los ve la dueña en el mail y el aviso de renovación y en Tu plan. */
function PaymentInfoPanel() {
  const empty: PaymentInfo = { holder: null, iban: null, bizum: null, note: null };
  const [saved, setSaved] = useState<PaymentInfo>(empty);
  const [form, setForm] = useState<PaymentInfo>(empty);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getPlatformPaymentInfo().then((p) => {
      setSaved(p);
      setForm(p);
    });
  }, []);

  const field = (k: keyof PaymentInfo) => form[k] ?? "";
  const set = (k: keyof PaymentInfo, v: string) => setForm((f) => ({ ...f, [k]: v || null }));
  const dirty = (Object.keys(form) as Array<keyof PaymentInfo>).some((k) => (form[k] ?? "") !== (saved[k] ?? ""));

  const save = async () => {
    setBusy(true);
    try {
      await savePlatformPaymentInfo(form);
      const fresh = await getPlatformPaymentInfo();
      setSaved(fresh);
      setForm(fresh);
      toast.success("Datos de pago guardados");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <h2 className="text-sm font-semibold">Datos para que te paguen</h2>
        <p className="text-xs text-muted-foreground">
          Los ve solo la dueña de cada box: en el mail y el aviso de renovación, en el mail de fin de prueba y en
          Configuración → Tu plan. Lo que dejes vacío no aparece.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Titular de la cuenta</div>
          <Input className="h-9" value={field("holder")} onChange={(e) => set("holder", e.target.value)} />
        </div>
        <div>
          <div className="mb-1 text-xs text-muted-foreground">IBAN</div>
          <Input className="h-9 font-mono" value={field("iban")} placeholder="ES00 0000 0000 0000 0000 0000" onChange={(e) => set("iban", e.target.value)} />
        </div>
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Bizum (número de móvil)</div>
          <Input className="h-9" inputMode="tel" value={field("bizum")} onChange={(e) => set("bizum", e.target.value)} />
        </div>
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Nota (opcional)</div>
          <Input className="h-9" value={field("note")} placeholder="Ej. pon el nombre de tu gimnasio en el concepto" onChange={(e) => set("note", e.target.value)} />
        </div>
      </div>
      <div className="flex justify-end">
        <Button size="sm" onClick={save} disabled={!dirty || busy}>
          {busy ? "Guardando…" : "Guardar datos de pago"}
        </Button>
      </div>
    </section>
  );
}

/** Cobro: mensual o anual, próximo cobro, registrar un pago y los últimos pagos. */
function BillingBlock({
  box,
  period,
  setPeriod,
  nextCharge,
  setNextCharge,
  suggestedAmount,
  onSaved,
}: {
  box: PlatformBox;
  period: BillingPeriod;
  setPeriod: (p: BillingPeriod) => void;
  nextCharge: string;
  setNextCharge: (d: string) => void;
  suggestedAmount: number;
  onSaved: () => void;
}) {
  const [paidOn, setPaidOn] = useState(toDateKey(new Date()));
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const register = async () => {
    const a = amount.trim() === "" ? suggestedAmount : Number(amount.replace(",", "."));
    if (!paidOn || Number.isNaN(a) || a < 0) {
      toast.error("Revisa la fecha y el importe");
      return;
    }
    setBusy(true);
    try {
      const next = await recordPayment({ tenantId: box.id, paidOn, period, amount: a, note: note.trim() || null });
      if (next) setNextCharge(next);
      toast.success(`${box.name}: pago registrado${next ? ` · próximo cobro el ${formatDate(next)}` : ""}`);
      setAmount("");
      setNote("");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo registrar");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    if (confirmDelete !== id) {
      setConfirmDelete(id);
      return;
    }
    try {
      await deletePayment(id);
      toast.success("Pago borrado. Si hace falta, corrige a mano la fecha del próximo cobro.");
      setConfirmDelete(null);
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo borrar");
    }
  };

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <div className="text-sm font-medium">Cobro</div>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Paga</div>
          <Select value={period} onValueChange={(v) => setPeriod(v as BillingPeriod)}>
            <SelectTrigger className="h-9 w-[130px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(PERIOD_LABEL) as BillingPeriod[]).map((p) => (
                <SelectItem key={p} value={p}>{PERIOD_LABEL[p]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Próximo cobro</div>
          <Input type="date" className="h-9 w-[160px]" value={nextCharge} onChange={(e) => setNextCharge(e.target.value)} />
        </div>
        <p className="pb-2 text-xs text-muted-foreground">
          {box.nextChargeOn ? `Le toca el ${formatDate(box.nextChargeOn)}.` : "Todavía sin pagos registrados."} Se corre sola al registrar un pago.
        </p>
      </div>

      <div className="space-y-2 rounded-md bg-muted/40 p-3">
        <div className="text-xs font-medium">Registrar pago</div>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <div className="mb-1 text-xs text-muted-foreground">Fecha en que pagó</div>
            <Input type="date" className="h-9 w-[160px]" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          </div>
          <div>
            <div className="mb-1 text-xs text-muted-foreground">Importe (€)</div>
            <Input type="number" min={0} step="0.01" className="h-9 w-[110px]" value={amount} placeholder={String(suggestedAmount)} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="min-w-[140px] flex-1">
            <div className="mb-1 text-xs text-muted-foreground">Nota</div>
            <Input className="h-9" value={note} placeholder="Ej. Bizum, transferencia" onChange={(e) => setNote(e.target.value)} />
          </div>
          <Button size="sm" className="h-9" onClick={register} disabled={busy}>
            {busy ? "Guardando…" : `Registrar pago ${period === "annual" ? "anual" : "mensual"}`}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Al registrarlo, el box pasa a "Activo" y el próximo cobro se corre {period === "annual" ? "un año" : "un mes"}.
        </p>
      </div>

      {box.payments.length > 0 && (
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Últimos pagos</div>
          <ul className="divide-y divide-border text-sm">
            {box.payments.map((pm) => (
              <li key={pm.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span>
                  {formatDate(pm.paidOn)} · {pm.amount !== null ? `${Number(pm.amount).toLocaleString("es-ES")} €` : "—"} ·{" "}
                  {PERIOD_LABEL[pm.period]}
                  {pm.coversUntil && <span className="text-muted-foreground"> · hasta el {formatDate(pm.coversUntil)}</span>}
                  {pm.note && <span className="text-muted-foreground"> · {pm.note}</span>}
                </span>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => remove(pm.id)}>
                  {confirmDelete === pm.id ? "¿Borrar? Toca otra vez" : <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Avisos de la plataforma: cada box nuevo que se registra y los cobros que tocan. */
function AlertsPanel({ alerts, onRead }: { alerts: PlatformAlert[]; onRead: () => void }) {
  const unread = alerts.filter((a) => !a.read_at).length;
  return (
    <section className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Bell className="h-4 w-4" strokeWidth={1.5} /> Avisos
          {unread > 0 && (
            <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ backgroundColor: "var(--brand)", color: "var(--brand-foreground)" }}>
              {unread} nuevo{unread === 1 ? "" : "s"}
            </span>
          )}
        </h2>
        {unread > 0 && (
          <Button size="sm" variant="ghost" onClick={onRead}>Marcar como vistos</Button>
        )}
      </div>
      {alerts.length === 0 ? (
        <p className="text-xs text-muted-foreground">Cuando alguien cree su box para probar Kinflow, o le toque pagar a un box, aparece acá.</p>
      ) : (
        <ul className="divide-y divide-border">
          {alerts.slice(0, 10).map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <div className={`text-sm ${a.read_at ? "text-muted-foreground" : "font-medium"}`}>{a.title}</div>
                {a.body && <div className="truncate text-xs text-muted-foreground">{a.body}</div>}
              </div>
              <span className="shrink-0 text-[11px] text-muted-foreground">
                {new Date(a.created_at).toLocaleString("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
