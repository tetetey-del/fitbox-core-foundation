import { Link } from "@tanstack/react-router";
import { AlertTriangle, Clock } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useDataVersion } from "@/lib/data-bus";
import { getFeeDue, shortDate } from "@/lib/services/fees.service";
import { formatMoney } from "@/lib/format";
import { currentTerms } from "@/lib/placeTerms";

/** Cartel para la socia al abrir la app: su cuota vence pronto, vence hoy o está vencida. */
export function FeeBanner() {
  const { currentUser } = useAuth();
  useDataVersion();
  if (!currentUser || currentUser.role !== "member") return null;
  const due = getFeeDue(currentUser.id);
  if (!due) return null;

  const expired = due.state === "expired";
  const place = currentTerms().place;
  const title = expired
    ? `Tu cuota está vencida desde el ${shortDate(due.endDate)}`
    : due.state === "today"
      ? "Tu cuota vence hoy"
      : `Tu cuota vence el ${shortDate(due.endDate)}`;
  const body = expired
    ? `Hasta renovarla no puedes reservar clases. Pásate por el ${place} para renovarla.`
    : `Renuévala en el ${place} para seguir reservando tus clases.`;
  const Icon = expired ? AlertTriangle : Clock;

  return (
    <Link
      to="/membresia"
      role="status"
      className={`mb-4 flex items-start gap-3 rounded-xl border p-4 transition-colors ${
        expired
          ? "border-red-500/40 bg-red-500/10 hover:bg-red-500/15"
          : "border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15"
      }`}
    >
      <Icon
        className={`mt-0.5 h-5 w-5 shrink-0 ${expired ? "text-red-400" : "text-amber-400"}`}
        strokeWidth={1.75}
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-semibold">{title}</span>
          <span className="font-semibold tabular-nums">{formatMoney(due.amount)}</span>
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground">
          {due.plan.name}. {body}
        </span>
      </span>
    </Link>
  );
}
