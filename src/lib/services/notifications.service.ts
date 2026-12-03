/**
 * @file Servicio de notificaciones internas.
 * Responsabilidad: crear notificaciones dirigidas a un usuario (con dedupe
 * opcional por clave), consultarlas para la sesión activa y escanear
 * cuotas por vencer o vencidas. No envía email ni push (eso lo hace el servidor en los boxes reales).
 */
import type { Notification, NotificationType } from "@/types";
import { notificationsRepo, notificationsRepoFor } from "@/lib/storage/repositories/notifications.repo";
import { listUsersOfTenant } from "@/lib/storage/repositories/users.repo";
import { getFeeDue, shortDate, type FeeDue } from "@/lib/services/fees.service";
import { formatMoney } from "@/lib/format";
import { sessionStore } from "@/lib/storage/session";
import { currentTerms } from "@/lib/placeTerms";

export interface NotifyInput {
  tenantId: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  linkTo?: string;
  dedupeKey?: string;
}

export function notify(input: NotifyInput): Notification | null {
  const repo = notificationsRepoFor(input.tenantId);
  if (input.dedupeKey) {
    const existing = repo.list().find(
      (n) => n.userId === input.userId && n.dedupeKey === input.dedupeKey,
    );
    if (existing) return existing;
  }
  return repo.create({
    tenantId: input.tenantId,
    userId: input.userId,
    type: input.type,
    title: input.title,
    body: input.body,
    linkTo: input.linkTo,
    dedupeKey: input.dedupeKey,
    read: false,
  });
}

export function notifyManyUsers(
  tenantId: string,
  userIds: string[],
  type: NotificationType,
  title: string,
  body: string,
  linkTo?: string,
) {
  userIds.forEach((userId) =>
    notify({ tenantId, userId, type, title, body, linkTo }),
  );
}

export function listMyNotifications(): Notification[] {
  const s = sessionStore.read();
  if (!s) return [];
  return notificationsRepo
    .query({ userId: s.userId })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getUnreadCount(): number {
  const s = sessionStore.read();
  if (!s) return 0;
  return notificationsRepo.query({ userId: s.userId, read: false }).length;
}

export function markRead(id: string): void {
  notificationsRepo.update(id, { read: true });
}

export function markAllRead(): void {
  const s = sessionStore.read();
  if (!s) return;
  notificationsRepo
    .query({ userId: s.userId, read: false })
    .forEach((n) => notificationsRepo.update(n.id, { read: true }));
}

/** Texto de los recordatorios de cuota (el servidor usa los mismos en kf_fee_notices). */
export function feeNoticeText(due: FeeDue, place: string): { title: string; body: string } {
  const what = `${due.plan.name}, ${formatMoney(due.amount)}`;
  if (due.state === "expired")
    return {
      title: "Tu cuota está vencida",
      body: `Tu cuota (${what}) venció el ${shortDate(due.endDate)}. Hasta renovarla no puedes reservar clases. Pásate por el ${place} para renovarla.`,
    };
  if (due.state === "today")
    return { title: "Tu cuota vence hoy", body: `Tu cuota (${what}) vence hoy. Renuévala en el ${place} para seguir reservando tus clases.` };
  return {
    title: "Tu cuota vence pronto",
    body: `Tu cuota (${what}) vence el ${shortDate(due.endDate)}. Renuévala en el ${place} para seguir reservando tus clases.`,
  };
}

/**
 * Recordatorios automáticos de cuota a cada socia: 3 días antes, el día del vencimiento y
 * al quedar vencida (una vez cada uno). Idempotente por membresía + fecha + momento.
 * Solo en la demo: en los boxes reales los manda el servidor todos los días (kf_fee_notices).
 */
export function scanExpiringMembershipsForTenant(tenantId: string): number {
  const place = currentTerms().place;
  let created = 0;
  listUsersOfTenant(tenantId)
    .filter((u) => u.role === "member")
    .forEach((u) => {
      const due = getFeeDue(u.id);
      if (!due || due.days < -30) return;
      const { title, body } = feeNoticeText(due, place);
      const key = `fee:${due.membership.id}:${due.endDate}:${due.state}`;
      if (notificationsRepoFor(tenantId).list().some((n) => n.userId === u.id && n.dedupeKey === key)) return;
      created++;
      notify({
        tenantId,
        userId: u.id,
        type: due.state === "expired" ? "membership_expired" : "membership_expiring",
        title,
        body,
        linkTo: "/membresia",
        dedupeKey: key,
      });
    });
  return created;
}

/** ¿Ya se le mandó a la socia el recordatorio automático de esta cuota? */
export function feeReminderSent(due: FeeDue): boolean {
  const key = `fee:${due.membership.id}:${due.endDate}:${due.state}`;
  return notificationsRepo.query({ userId: due.userId }).some((n) => n.dedupeKey === key);
}

export function relativeTime(iso: string): string {
  const d = new Date(iso).getTime();
  const now = Date.now();
  const diff = Math.max(0, now - d);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const days = Math.floor(h / 24);
  if (days < 7) return `hace ${days} d`;
  return new Date(iso).toLocaleDateString("es-ES", { day: "2-digit", month: "short" });
}
