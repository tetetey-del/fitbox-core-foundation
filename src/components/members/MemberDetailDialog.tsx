import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import type { User } from "@/types";
import {
  getActiveMembership,
  getMembershipStatus,
  membershipToCharge,
  getPlan,
} from "@/lib/services/membership.service";
import { useDataVersion } from "@/lib/data-bus";
import { AssignPlanDialog } from "./AssignPlanDialog";
import { PaymentDialog } from "./PaymentDialog";
import { MembershipBadge } from "./MembershipBadge";
import { CreditsBadge } from "./CreditsBadge";
import { MemberProfileTab } from "./memberDetail/MemberProfileTab";
import { MemberMembershipTab } from "./memberDetail/MemberMembershipTab";
import { MemberPaymentsTab } from "./memberDetail/MemberPaymentsTab";
import { MemberAttendanceTab } from "./memberDetail/MemberAttendanceTab";
import { MemberNotesTab } from "./memberDetail/MemberNotesTab";
import { UserAvatar } from "@/components/members/UserAvatar";
import { MemberPRsTab } from "./memberDetail/MemberPRsTab";
import { useAuth } from "@/contexts/AuthContext";
import { useModules } from "@/hooks/useModules";
import { Button } from "@/components/ui/button";
import { MessageCircle, Send, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { deleteMember } from "@/lib/services/memberRemoval.service";
import { toast } from "sonner";
import { notifyDataChanged } from "@/lib/data-bus";
import {
  buildInvitationLink,
  createInvitation,
  listInvitationsForTenant,
} from "@/lib/services/invitations.service";
import { whatsappInviteUrl } from "@/components/socios/InvitationsSection";

// Re-export para no romper importadores existentes.
export { lastAttendanceOf } from "./memberDetail/attendance.helpers";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  user: User | null;
}

/**
 * Diálogo de ficha completa del socio. Se compone de 4 secciones
 * independientes (perfil, membresía, pagos, asistencia) definidas en
 * `./memberDetail/*` y de los diálogos anidados para asignar plan y
 * registrar pagos.
 */
export function MemberDetailDialog({ open, onOpenChange, user }: Props) {
  useDataVersion();
  const [assigning, setAssigning] = useState(false);
  const [paying, setPaying] = useState(false);
  const { currentUser } = useAuth();
  const modules = useModules();
  // El coach ve una ficha recortada: nombre, foto, notas, marcas y asistencia. Sin cuota, pagos ni datos personales.
  const isCoach = currentUser?.role === "coach";

  if (!user) return null;

  if (isCoach) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <UserAvatar name={user.name} src={user.avatar} className="h-10 w-10 text-sm" />
              {user.name}
            </DialogTitle>
            <DialogDescription>Notas, marcas y asistencia.</DialogDescription>
          </DialogHeader>
          <MemberNotesTab memberId={user.id} />
          {modules.prs && (
            <>
              <Separator />
              <MemberPRsTab userId={user.id} />
            </>
          )}
          <Separator />
          <MemberAttendanceTab userId={user.id} />
        </DialogContent>
      </Dialog>
    );
  }

  const membership = getActiveMembership(user.id);
  const plan = membership ? getPlan(membership.planId) : null;
  const uiStatus = getMembershipStatus(user.id);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <UserAvatar name={user.name} src={user.avatar} className="h-10 w-10 text-sm" />
              {user.name}
              <MembershipBadge status={uiStatus} />
              <CreditsBadge userId={user.id} />
            </DialogTitle>
            <DialogDescription>{user.email}</DialogDescription>
          </DialogHeader>

          {user.role === "member" && <InviteToAppButton user={user} />}

          <MemberProfileTab user={user} />
          <Separator />
          <MemberNotesTab memberId={user.id} />
          <Separator />
          <MemberMembershipTab
            userId={user.id}
            onAssign={() => setAssigning(true)}
            onPay={() => setPaying(true)}
          />
          <Separator />
          <MemberPaymentsTab userId={user.id} onNewPayment={() => setPaying(true)} />
          <Separator />
          <MemberAttendanceTab userId={user.id} />

          {user.role === "member" && (
            <>
              <Separator />
              <DeleteMemberButton user={user} onDeleted={() => onOpenChange(false)} />
            </>
          )}
        </DialogContent>
      </Dialog>

      <AssignPlanDialog open={assigning} onOpenChange={setAssigning} userId={user.id} />
      <PaymentDialog
        open={paying}
        onOpenChange={setPaying}
        userId={user.id}
        membershipId={membershipToCharge(user.id)?.id}
      />
    </>
  );
}

/**
 * Mandarle la invitación a la app a un socio que ya tiene ficha (por WhatsApp y/o email).
 * Si ya tiene una invitación pendiente, la reutiliza.
 */
function InviteToAppButton({ user }: { user: User }) {
  const { currentTenant, session } = useAuth();
  if (!currentTenant || !session) return null;
  const phone = user.profile?.phone?.trim() ?? "";
  const email = user.email?.trim() ?? "";
  const pending = listInvitationsForTenant(currentTenant.id).find(
    (i) =>
      i.status === "pending" &&
      (i.memberId === user.id || (!!email && i.email?.toLowerCase() === email.toLowerCase())),
  );
  const accepted = listInvitationsForTenant(currentTenant.id).some(
    (i) => i.status === "accepted" && (i.memberId === user.id || i.acceptedByUserId === user.id),
  );
  if (accepted) return null;

  const send = () => {
    const inv =
      pending ??
      createInvitation({
        tenantId: currentTenant.id,
        invitedBy: session.userId,
        role: "member",
        email: email || undefined,
        phone: phone || undefined,
        memberId: user.id,
      });
    notifyDataChanged();
    if (phone) {
      window.open(
        whatsappInviteUrl(
          currentTenant.name,
          buildInvitationLink(inv.code),
          phone,
          currentTenant.settings?.currency,
        ),
        "_blank",
        "noopener",
      );
    } else {
      navigator.clipboard?.writeText(buildInvitationLink(inv.code)).catch(() => {});
    }
    toast.success(pending ? "Invitación reenviada" : "Invitación enviada", {
      description: [
        phone ? "Se abrió WhatsApp" : "",
        email && !pending ? `le llega por email a ${email}` : "",
        !phone ? "enlace copiado" : "",
      ]
        .filter(Boolean)
        .join(" · "),
    });
  };

  // No sabemos desde acá si ya creó su cuenta: el botón es discreto y solo dice qué hace.
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={send}>
        {phone ? (
          <MessageCircle className="mr-2 h-4 w-4 text-[#25D366]" strokeWidth={1.75} />
        ) : (
          <Send className="mr-2 h-4 w-4" strokeWidth={1.5} />
        )}
        {pending ? "Reenviar invitación a la app" : "Invitar a la app"}
      </Button>
      {pending && (
        <span className="text-xs text-muted-foreground">Tiene una invitación pendiente.</span>
      )}
    </div>
  );
}

/** Eliminar un socio cargado por error: se borra su ficha con todo lo suyo. */
function DeleteMemberButton({ user, onDeleted }: { user: User; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          ¿Lo cargaste por error? Si el socio se va, mejor cancela su plan: así queda su historial.
        </p>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
          onClick={() => setOpen(true)}
        >
          <Trash2 className="mr-1.5 h-3.5 w-3.5" strokeWidth={1.5} />
          Eliminar socio
        </Button>
      </div>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar a {user.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borran su ficha, su plan, sus pagos, sus reservas y sus marcas, y deja de tener acceso a la app.
              No se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteMember(user.id)) {
                  toast.success(`${user.name} eliminado`);
                  notifyDataChanged();
                  onDeleted();
                } else toast.error("No se pudo eliminar");
              }}
            >
              Eliminar socio
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
