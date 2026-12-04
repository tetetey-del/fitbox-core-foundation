/**
 * @file Eliminar un socio cargado por error (o una prueba): se borran su ficha y todo lo suyo
 * (plan, pagos, reservas, asistencias, marcas, notas, invitaciones…). Si tenía cuenta en la app,
 * el servidor le quita el acceso a este gimnasio.
 */
import { usersRepo } from "@/lib/storage/repositories/users.repo";
import { bookingsRepo } from "@/lib/storage/repositories/bookings.repo";
import { checkinsRepo } from "@/lib/storage/repositories/checkins.repo";
import { membershipsRepo } from "@/lib/storage/repositories/memberships.repo";
import { paymentsRepo } from "@/lib/storage/repositories/payments.repo";
import { personalRecordsRepo } from "@/lib/storage/repositories/personalRecords.repo";
import { bodyMetricsRepo } from "@/lib/storage/repositories/bodyMetrics.repo";
import { coachNotesRepo } from "@/lib/storage/repositories/coachNotes.repo";
import { invitationsRepo } from "@/lib/storage/repositories/invitations.repo";
import { notificationsRepo } from "@/lib/storage/repositories/notifications.repo";
import { ordersRepo } from "@/lib/storage/repositories/orders.repo";
import { challengeParticipantsRepo } from "@/lib/storage/repositories/challenges.repo";
import { programAssignmentsRepo, programProgressRepo } from "@/lib/storage/repositories/programs.repo";

type Removable = { list(): { id: string }[]; remove(id: string): boolean };

function removeWhere(repo: Removable, match: (r: Record<string, unknown>) => boolean): number {
  const ids = repo.list().filter((r) => match(r as unknown as Record<string, unknown>)).map((r) => r.id);
  ids.forEach((id) => repo.remove(id));
  return ids.length;
}

export function deleteMember(userId: string): boolean {
  const user = usersRepo.getById(userId);
  if (!user || user.role === "admin") return false;
  const byUser = (r: Record<string, unknown>) => r.userId === userId;
  const byMember = (r: Record<string, unknown>) => r.memberId === userId;
  for (const repo of [
    bookingsRepo,
    checkinsRepo,
    membershipsRepo,
    paymentsRepo,
    personalRecordsRepo,
    bodyMetricsRepo,
    notificationsRepo,
    ordersRepo,
    challengeParticipantsRepo,
    programAssignmentsRepo,
    programProgressRepo,
  ] as Removable[]) {
    removeWhere(repo, byUser);
  }
  removeWhere(coachNotesRepo as Removable, byMember);
  removeWhere(invitationsRepo as Removable, (r) => r.memberId === userId || r.acceptedByUserId === userId);
  return usersRepo.remove(userId);
}
