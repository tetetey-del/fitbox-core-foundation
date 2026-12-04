/**
 * @file "Nuevo socio": un solo formulario para dar de alta a alguien e invitarlo a la app.
 * Socio: se crea su ficha (y su plan, si se elige) y se le manda la invitación por WhatsApp,
 * por email o por los dos (por defecto, por lo que haya cargado). Coach: solo la invitación.
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Copy, Mail, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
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
import { useAuth } from "@/contexts/AuthContext";
import { notifyDataChanged } from "@/lib/data-bus";
import { todayKey } from "@/lib/memberData";
import { formatPlanPrice } from "@/lib/format";
import { limitReached } from "@/lib/plans";
import { buildInvitationLink, createInvitation } from "@/lib/services/invitations.service";
import { assignMembership, registerPayment } from "@/lib/services/membership.service";
import { PAYMENT_METHOD_LABEL, type PaymentMethod } from "@/types";
import { membershipPlansRepoFor } from "@/lib/storage/repositories/membershipPlans.repo";
import { usersRepo } from "@/lib/storage/repositories/users.repo";
import { UpgradeDialog } from "@/components/plan/UpgradeDialog";
import { whatsappInviteUrl } from "./InvitationsSection";
import type { Invitation } from "@/types";

type Role = "member" | "coach";

export function NewPersonDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { currentTenant, session } = useAuth();
  const [role, setRole] = useState<Role>("member");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [planId, setPlanId] = useState("");
  // Si ya pagó, el plan arranca hoy; si no, queda "Pendiente de pago" hasta que se registre el pago.
  const [paidNow, setPaidNow] = useState(false);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("efectivo");
  const [byWhatsapp, setByWhatsapp] = useState(true);
  const [byEmail, setByEmail] = useState(true);
  const [done, setDone] = useState<{
    inv: Invitation | null;
    name: string;
    phone: string;
    wa: boolean;
    mail: boolean;
  } | null>(null);
  const [upgrade, setUpgrade] = useState<{ kind: "members" | "coaches"; max: number } | null>(null);

  const plans = useMemo(
    () => (currentTenant ? membershipPlansRepoFor(currentTenant.id).query({ active: true }) : []),
    [currentTenant, open],
  );

  useEffect(() => {
    if (open) {
      setRole("member");
      setName("");
      setPhone("");
      setEmail("");
      setBirthDate("");
      setPlanId("");
      setPaidNow(false);
      setPayMethod("efectivo");
      setByWhatsapp(true);
      setByEmail(true);
      setDone(null);
    }
  }, [open]);

  const selectedPlan = plans.find((p) => p.id === planId);
  const hasPhone = phone.replace(/\D/g, "").length >= 8;
  const hasEmail = /^\S+@\S+\.\S+$/.test(email.trim());
  const sendWa = byWhatsapp && hasPhone;
  const sendMail = byEmail && hasEmail;

  const submit = () => {
    if (!currentTenant || !session) return;
    if (!name.trim()) return toast.error("Pon el nombre");
    if (!hasPhone && !hasEmail) return toast.error("Pon al menos el móvil o el email");
    if (email.trim() && !hasEmail) return toast.error("Revisa el email");
    const kind = role === "coach" ? "coaches" : "members";
    const max = limitReached(currentTenant, kind);
    if (max !== null) return setUpgrade({ kind, max });

    let memberId: string | undefined;
    if (role === "member") {
      const u = usersRepo.create({
        tenantId: currentTenant.id,
        name: name.trim(),
        email: hasEmail ? email.trim().toLowerCase() : "",
        role: "member",
        profile: { phone: phone.trim() || undefined, birthDate: birthDate || undefined },
      });
      memberId = u.id;
      if (planId) {
        const plan = plans.find((p) => p.id === planId);
        const paid = paidNow && !!plan && plan.priceMonthly > 0;
        const r = assignMembership(u.id, planId, new Date(), { pending: !paid });
        if (!r.ok) toast.error(r.reason);
        else if (paid && plan && r.membership) {
          registerPayment({
            userId: u.id,
            membershipId: r.membership.id,
            amount: plan.priceMonthly,
            method: payMethod,
            date: todayKey(),
            notes: `Alta ${plan.name}`,
            undo: { membershipId: r.membership.id, prev: null },
          });
        }
      }
    }

    let inv: Invitation | null = null;
    if (sendWa || sendMail || role === "coach") {
      inv = createInvitation({
        tenantId: currentTenant.id,
        invitedBy: session.userId,
        role,
        email: hasEmail ? email.trim() : undefined,
        phone: phone.trim() || undefined,
        memberId,
        sendEmail: sendMail,
      });
      if (sendWa) {
        window.open(
          whatsappInviteUrl(
            currentTenant.name,
            buildInvitationLink(inv.code),
            phone.trim(),
            currentTenant.settings?.currency,
          ),
          "_blank",
          "noopener",
        );
      }
    }
    notifyDataChanged();
    setDone({ inv, name: name.trim(), phone: phone.trim(), wa: sendWa, mail: sendMail });
  };

  const copyLink = () => {
    if (!done?.inv) return;
    navigator.clipboard
      .writeText(buildInvitationLink(done.inv.code))
      .then(() => toast.success("Enlace copiado"))
      .catch(() => toast.error("No se pudo copiar"));
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {done ? (role === "coach" ? "Coach invitado" : "Socio creado") : "Nuevo socio"}
            </DialogTitle>
          </DialogHeader>

          {!done ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex gap-2 sm:col-span-2" role="group" aria-label="Tipo">
                {(["member", "coach"] as Role[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={role === r}
                    onClick={() => setRole(r)}
                    className={`flex-1 rounded-md border px-3 py-2 text-sm transition-colors ${
                      role === r
                        ? "border-foreground bg-foreground text-background"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    {r === "member" ? "Socio/a" : "Coach"}
                  </button>
                ))}
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs text-muted-foreground">Nombre y apellido *</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Móvil</Label>
                <Input
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={
                    currentTenant?.settings?.currency === "ARS" ? "2302 123456" : "600 123 456"
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Email</Label>
                <Input
                  type="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {role === "member" && (
                <>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Fecha de nacimiento</Label>
                    <Input
                      type="date"
                      value={birthDate}
                      max={todayKey()}
                      onChange={(e) => setBirthDate(e.target.value)}
                    />
                  </div>
                  {plans.length > 0 && (
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Plan</Label>
                      <Select value={planId} onValueChange={setPlanId}>
                        <SelectTrigger>
                          <SelectValue placeholder="Sin plan por ahora" />
                        </SelectTrigger>
                        <SelectContent>
                          {plans.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name} · {formatPlanPrice(p.priceMonthly)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {(selectedPlan?.priceMonthly ?? 0) > 0 && (
                    <div className="space-y-2 rounded-md border border-border p-3 sm:col-span-2">
                      <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox checked={paidNow} onCheckedChange={(v) => setPaidNow(v === true)} />
                        Ya pagó {formatPlanPrice(selectedPlan?.priceMonthly ?? 0)}: el plan arranca hoy
                      </label>
                      {paidNow ? (
                        <Select value={payMethod} onValueChange={(v) => setPayMethod(v as PaymentMethod)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {(Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[]).map((m) => (
                              <SelectItem key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Queda pendiente de pago: el plan empieza a correr cuando registres el pago.
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}

              <div className="space-y-2 rounded-md border border-border p-3 sm:col-span-2">
                <div className="text-sm font-medium">Enviar invitación a la app</div>
                <label
                  className={`flex items-center gap-2 text-sm ${hasPhone ? "cursor-pointer" : "opacity-50"}`}
                >
                  <Checkbox
                    checked={sendWa}
                    disabled={!hasPhone}
                    onCheckedChange={(v) => setByWhatsapp(v === true)}
                  />
                  <MessageCircle className="h-4 w-4 text-[#25D366]" strokeWidth={1.75} />
                  Por WhatsApp{" "}
                  {!hasPhone && (
                    <span className="text-xs text-muted-foreground">(pon el móvil)</span>
                  )}
                </label>
                <label
                  className={`flex items-center gap-2 text-sm ${hasEmail ? "cursor-pointer" : "opacity-50"}`}
                >
                  <Checkbox
                    checked={sendMail}
                    disabled={!hasEmail}
                    onCheckedChange={(v) => setByEmail(v === true)}
                  />
                  <Mail className="h-4 w-4" strokeWidth={1.5} />
                  Por email{" "}
                  {!hasEmail && (
                    <span className="text-xs text-muted-foreground">(pon el email)</span>
                  )}
                </label>
                <p className="text-xs text-muted-foreground">
                  {role === "member"
                    ? "Con la invitación crea su cuenta, reserva clases y completa su DNI, dirección y contacto de emergencia. Si no marcas ninguna, solo queda su ficha."
                    : "Con la invitación crea su cuenta de coach."}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <p>
                <span className="font-medium">{done.name}</span>{" "}
                {done.inv
                  ? done.wa && done.mail
                    ? "ya tiene su invitación: se abrió WhatsApp para mandársela y le llega también por email."
                    : done.wa
                      ? "ya tiene su invitación: se abrió WhatsApp para mandársela."
                      : done.mail
                        ? "ya tiene su invitación: le llega por email."
                        : "ya tiene su invitación. Compártele el enlace."
                  : "quedó en tu lista de socios. Cuando quieras, invítalo desde su ficha o desde Invitaciones."}
              </p>
              {done.inv && (
                <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
                  <code className="block break-all font-mono text-xs">
                    {buildInvitationLink(done.inv.code)}
                  </code>
                  <div className="text-xs text-muted-foreground">
                    Código{" "}
                    <span className="font-mono font-semibold tracking-wider text-foreground">
                      {done.inv.code}
                    </span>{" "}
                    · válido hasta {new Date(done.inv.expiresAt).toLocaleDateString("es-ES")}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="gap-2">
            {!done ? (
              <>
                <Button variant="ghost" onClick={() => onOpenChange(false)}>
                  Cancelar
                </Button>
                <Button onClick={submit}>
                  {role === "coach"
                    ? "Invitar coach"
                    : sendWa || sendMail
                      ? "Crear e invitar"
                      : "Crear socio"}
                </Button>
              </>
            ) : (
              <>
                {done.inv && (
                  <Button variant="outline" onClick={copyLink}>
                    <Copy className="mr-2 h-4 w-4" strokeWidth={1.5} /> Copiar enlace
                  </Button>
                )}
                {done.inv && done.phone && currentTenant && (
                  <Button asChild variant="outline">
                    <a
                      href={whatsappInviteUrl(
                        currentTenant.name,
                        buildInvitationLink(done.inv.code),
                        done.phone,
                        currentTenant.settings?.currency,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle className="mr-2 h-4 w-4 text-[#25D366]" strokeWidth={1.75} />{" "}
                      Abrir WhatsApp
                    </a>
                  </Button>
                )}
                <Button onClick={() => onOpenChange(false)}>Listo</Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <UpgradeDialog
        open={upgrade !== null}
        onOpenChange={(o) => !o && setUpgrade(null)}
        kind={upgrade?.kind}
        max={upgrade?.max}
      />
    </>
  );
}
