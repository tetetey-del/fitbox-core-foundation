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
  PendingInvitations,
  whatsappInviteUrl,
} from "@/components/socios/InvitationsSection";
import { UserAvatar } from "@/components/members/UserAvatar";
import { NewPersonDialog } from "@/components/socios/NewPersonDialog";

export const Route = createFileRoute("/socios")({ component: SociosPage });

const FILTERS: (MembershipUiStatus | "all")[] = ["all", "active", "expiring_soon", "expired", "pending", "none"];
const FILTER_LABEL: Record<(typeof FILTERS)[number], string> = {
  all: "Todos",
  active: MEMBERSHIP_UI_LABEL.active,
  expiring_soon: MEMBERSHIP_UI_LABEL.expiring_soon,
  expired: MEMBERSHIP_UI_LABEL.expired,
  pending: MEMBERSHIP_UI_LABEL.pending,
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
  const [selected, setSelected] = useState<User | null>(null);
  // El coach ve la lista recortada: sin email, plan, créditos ni estado de la cuota.
  const isCoach = currentUser?.role === "coach";
  // Límite de socios del plan (Starter 50, Pro 150). Al pasarse, se explica y se ofrece el plan siguiente.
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
        help={isCoach ? "coach-notas" : "socios"}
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

      <NewPersonDialog open={creating} onOpenChange={setCreating} />
      <UpgradeDialog open={upgrade !== null} onOpenChange={(o) => !o && setUpgrade(null)} kind="members" max={upgrade ?? 50} />
    </AppLayout>
  );
}

