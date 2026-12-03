import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { todayKey } from "@/lib/memberData";
import { useRequireModule } from "@/hooks/useRequireModule";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Search } from "lucide-react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import type { MembershipUiStatus, User } from "@/types";
import { MEMBERSHIP_UI_LABEL } from "@/types";
import { usersRepo } from "@/lib/storage/repositories/users.repo";
import { useAuth } from "@/contexts/AuthContext";
import { Checkbox } from "@/components/ui/checkbox";
import { buildInvitationLink, createInvitation } from "@/lib/services/invitations.service";
import { isCloudSession } from "@/lib/cloud/bookings";
import { limitReached } from "@/lib/plans";
import { listLocations, locationName, userLocationId } from "@/lib/services/locations.service";
import { UpgradeDialog } from "@/components/plan/UpgradeDialog";
import { useDataVersion, notifyDataChanged } from "@/lib/data-bus";
import {
  getActiveMembership,
  getMembershipStatus,
  getPlan,
} from "@/lib/services/membership.service";
import { MembershipBadge } from "@/components/members/MembershipBadge";
import { CreditsBadge } from "@/components/members/CreditsBadge";
import {
  MemberDetailDialog,
  lastAttendanceOf,
} from "@/components/members/MemberDetailDialog";
import { classesLabel, totalAttendance } from "@/components/members/memberDetail/attendance.helpers";
import {
  InviteButton,
  InviteMemberDialog,
  PendingInvitations,
  whatsappInviteUrl,
} from "@/components/socios/InvitationsSection";
import { UserAvatar } from "@/components/members/UserAvatar";

export const Route = createFileRoute("/socios")({ component: SociosPage });

const FILTERS: (MembershipUiStatus | "all")[] = ["all", "active", "expiring_soon", "expired", "none"];
const FILTER_LABEL: Record<(typeof FILTERS)[number], string> = {
  all: "Todos",
  active: MEMBERSHIP_UI_LABEL.active,
  expiring_soon: MEMBERSHIP_UI_LABEL.expiring_soon,
  expired: MEMBERSHIP_UI_LABEL.expired,
  none: MEMBERSHIP_UI_LABEL.none,
};

function SociosPage() {
  useRequireModule("socios");
  const { currentUser, currentTenant } = useAuth();
  const navigate = useNavigate();
  useDataVersion();

  useEffect(() => {
    if (currentUser && currentUser.role !== "admin" && currentUser.role !== "coach") {
      navigate({ to: "/dashboard" });
    }
  }, [currentUser, navigate]);

  const members = useMemo(
    () => usersRepo.list().filter((u) => u.role === "member"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [useDataVersion()],
  );
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const locations = listLocations();
  const multiLocation = locations.length > 1;
  const [locationFilter, setLocationFilter] = useState("all");
  const [creating, setCreating] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [selected, setSelected] = useState<User | null>(null);
  // El coach ve la lista recortada: sin email, plan, créditos ni estado de la cuota.
  const isCoach = currentUser?.role === "coach";
  // Plan Starter: hasta 50 socios. Al pasarse, se explica y se ofrece el Pro.
  const [upgrade, setUpgrade] = useState<number | null>(null);
  const guard = (open: () => void) => () => {
    const max = limitReached(currentTenant, "members");
    if (max !== null) setUpgrade(max);
    else open();
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members
      .filter((u) => (q ? u.name.toLowerCase().includes(q) || (!isCoach && u.email.toLowerCase().includes(q)) : true))
      .filter((u) => (filter === "all" ? true : getMembershipStatus(u.id) === filter))
      .filter((u) => (!multiLocation || locationFilter === "all" ? true : userLocationId(u) === locationFilter))
      .sort((a, b) => a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, query, filter, isCoach, locationFilter, multiLocation, useDataVersion()]);

  return (
    <AppLayout>
      <PageHeader
        title="Socios"
        description={`${members.length} socio${members.length === 1 ? "" : "s"} en ${currentTenant?.name}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2 flex-1 min-w-[240px] max-w-md">
          <div className="relative flex-1">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isCoach ? "Buscar por nombre" : "Buscar por nombre o email"}
              className="pl-8"
            />
          </div>
          {!isCoach && <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
            <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {FILTERS.map((f) => (
                <SelectItem key={f} value={f}>{FILTER_LABEL[f]}</SelectItem>
              ))}
            </SelectContent>
          </Select>}
          {multiLocation && (
            <Select value={locationFilter} onValueChange={setLocationFilter}>
              <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las sedes</SelectItem>
                {locations.map((l) => (
                  <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        {!isCoach && <div className="flex items-center gap-2">
          <InviteButton onClick={() => setInviting(true)} />
          <Button onClick={guard(() => setCreating(true))}>
            <Plus className="h-4 w-4 mr-2" strokeWidth={1.5} />
            Nuevo socio
          </Button>
        </div>}
      </div>
      {currentTenant && !isCoach && <PendingInvitations tenantId={currentTenant.id} />}

      <div className="rounded-lg border border-border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Socio</TableHead>
              {!isCoach && <TableHead>Plan</TableHead>}
              {!isCoach && <TableHead>Créditos</TableHead>}
              {!isCoach && <TableHead>Estado</TableHead>}
              <TableHead>Asistencia</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-sm text-muted-foreground">
                  Sin resultados.
                </TableCell>
              </TableRow>
            )}
            {filtered.map((u) => {
              const membership = getActiveMembership(u.id);
              const plan = membership ? getPlan(membership.planId) : null;
              const status = getMembershipStatus(u.id);
              const last = lastAttendanceOf(u.id);
              return (
                <TableRow
                  key={u.id}
                  className="cursor-pointer"
                  onClick={() => setSelected(u)}
                >
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar name={u.name} src={u.avatar} className="h-9 w-9" />
                      <div className="min-w-0">
                        <div className="font-medium">{u.name}</div>
                        {!isCoach && <div className="text-xs text-muted-foreground truncate">{u.email}</div>}
                        {multiLocation && <div className="text-xs text-muted-foreground truncate">{locationName(userLocationId(u))}</div>}
                        <div className="text-xs font-medium sm:hidden" style={{ color: "var(--brand)" }}>
                          {classesLabel(totalAttendance(u.id))} hechas
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  {!isCoach && <TableCell className="text-muted-foreground">{plan?.name ?? "—"}</TableCell>}
                  {!isCoach && <TableCell><CreditsBadge userId={u.id} /></TableCell>}
                  {!isCoach && <TableCell><MembershipBadge status={status} /></TableCell>}
                  <TableCell className="text-sm">
                    <div className="font-medium">{classesLabel(totalAttendance(u.id))}</div>
                    <div className="text-xs text-muted-foreground">{last ? `Última: ${last}` : "Sin asistencias"}</div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <MemberDetailDialog
        open={!!selected}
        onOpenChange={(o) => !o && setSelected(null)}
        user={selected}
      />

      <NewMemberDialog open={creating} onOpenChange={setCreating} />
      <UpgradeDialog open={upgrade !== null} onOpenChange={(o) => !o && setUpgrade(null)} kind="members" max={upgrade ?? 50} />
      <InviteMemberDialog open={inviting} onOpenChange={setInviting} />
    </AppLayout>
  );
}

function NewMemberDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { currentTenant, session } = useAuth();
  const [name, setName] = useState("");
  // Por defecto también se le manda la invitación para que pueda entrar a la app.
  const [invite, setInvite] = useState(true);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [birthDate, setBirthDate] = useState("");

  useEffect(() => {
    if (open) {
      setName("");
      setPhone("");
      setEmail("");
      setBirthDate("");
      setInvite(true);
    }
  }, [open]);

  const submit = () => {
    if (!currentTenant) return;
    if (!name.trim() || !phone.trim() || !email.trim()) {
      return toast.error("Nombre, teléfono y email son obligatorios");
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return toast.error("Revisa el email");
    usersRepo.create({
      tenantId: currentTenant.id,
      name: name.trim(),
      email: email.trim(),
      role: "member",
      profile: { phone: phone.trim(), birthDate: birthDate || undefined },
    });
    if (invite && session) {
      // Al aceptar, la invitación se une a esta misma ficha (mismo email).
      const inv = createInvitation({
        tenantId: currentTenant.id,
        invitedBy: session.userId,
        role: "member",
        email: email.trim(),
        phone: phone.trim(),
      });
      const wa = whatsappInviteUrl(currentTenant.name, buildInvitationLink(inv.code), phone.trim(), currentTenant.settings?.currency);
      toast.success("Socio creado e invitado a la app", {
        description: isCloudSession()
          ? `Le llega la invitación por email a ${email.trim()}. Al entrar completa su DNI, dirección y contacto de emergencia.`
          : "Comparte la invitación para que entre a la app y complete el resto de sus datos.",
        action: { label: "WhatsApp", onClick: () => window.open(wa, "_blank", "noopener") },
        duration: 10000,
      });
    } else {
      toast.success("Socio creado", {
        description: "Todavía no puede entrar a la app. Cuando quieras, invítalo desde Invitar con este mismo email.",
      });
    }
    notifyDataChanged();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo socio</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs text-muted-foreground">Nombre y apellido *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Teléfono *</Label>
            <Input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+34 600 000 000" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Email *</Label>
            <Input type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Fecha de nacimiento</Label>
            <Input type="date" value={birthDate} max={todayKey()} onChange={(e) => setBirthDate(e.target.value)} />
          </div>
          <label className="flex items-start gap-3 rounded-md border border-border p-3 text-sm cursor-pointer sm:col-span-2">
            <Checkbox checked={invite} onCheckedChange={(v) => setInvite(v === true)} className="mt-0.5" />
            <span>
              Invitarlo a la app
              <span className="block text-xs text-muted-foreground">
                Le llega un enlace para crear su cuenta y reservar clases. Si no lo marcas, solo queda la ficha en tu lista.
              </span>
            </span>
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Si no sabes la fecha de nacimiento, déjala vacía: al entrar, la app le pide al socio que la complete junto con su DNI, dirección y contacto de emergencia.
          </p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={submit}>Crear socio</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
