import { useState } from "react";
import { toast } from "sonner";
import { CalendarOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/contexts/AuthContext";
import { notifyDataChanged, useDataVersion } from "@/lib/data-bus";
import { formatLongDay, toDateKey } from "@/lib/date";
import { classSessionsRepo } from "@/lib/storage/repositories/classSessions.repo";
import {
  closeDays,
  datesBetween,
  listClosedDays,
  reopenDay,
} from "@/lib/services/closedDays.service";
import { currentTerms } from "@/lib/placeTerms";

/**
 * Clases → Días cerrados: festivos y vacaciones. Cerrar un día cancela sus clases
 * (avisa y devuelve créditos) y queda bloqueado para que no se vuelvan a generar.
 */
export function ClosedDaysManager() {
  useDataVersion();
  const { currentUser } = useAuth();
  const today = toDateKey(new Date());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [post, setPost] = useState(true);
  const upcoming = listClosedDays(today);

  const dates = from ? datesBetween(from, to || from) : [];
  const affected = classSessionsRepo
    .list()
    .filter((s) => dates.includes(s.date) && s.status !== "cancelled").length;

  const submit = () => {
    if (!from) return toast.error("Elige la fecha");
    if (to && to < from) return toast.error("La fecha final es anterior a la inicial");
    const r = closeDays(dates, { reason, postToFeed: post, authorId: currentUser?.id });
    notifyDataChanged();
    toast.success(r.days === 1 ? "Día cerrado" : `${r.days} días cerrados`, {
      description: r.cancelled
        ? `Se cancelaron ${r.cancelled} clases y se avisó a los socios.`
        : "No había clases programadas.",
    });
    setReason("");
    setTo("");
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-lg border border-border bg-card p-5">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <CalendarOff className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--brand)" }} />
            Cerrar un día (festivo, vacaciones…)
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Se cancelan todas las clases de esos días: los socios anotados reciben un aviso y
            recuperan su clase. Además, el día queda bloqueado: aunque vuelvas a generar el horario,
            ese día no se crean clases. Las semanas siguientes siguen igual.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Día</Label>
            <Input type="date" min={today} value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Hasta (opcional)</Label>
            <Input
              type="date"
              min={from || today}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Motivo</Label>
            <Input
              value={reason}
              placeholder="Ej. Festivo: Inmaculada"
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={post} onCheckedChange={(v) => setPost(v === true)} />
          Publicar un aviso en el Feed
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {dates.length > 1
              ? `${dates.length} días`
              : dates.length === 1
                ? formatLongDay(dates[0])
                : ""}
            {dates.length > 0 &&
              ` · ${affected === 0 ? "sin clases programadas" : affected === 1 ? "1 clase se cancela" : `${affected} clases se cancelan`}`}
          </span>
          <Button onClick={submit} disabled={!from}>
            {dates.length > 1 ? `Cerrar ${dates.length} días` : "Cerrar este día"}
          </Button>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Próximos días cerrados</h3>
        {upcoming.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay días cerrados. El {currentTerms().place} abre según su horario.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {upcoming.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium first-letter:uppercase">
                    {formatLongDay(d.date)}
                  </div>
                  {d.reason && (
                    <div className="truncate text-xs text-muted-foreground">{d.reason}</div>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    reopenDay(d.id);
                    notifyDataChanged();
                    toast.success("Día abierto otra vez", {
                      description:
                        "Las clases que se cancelaron siguen canceladas. Si hace falta, vuelve a generar ese día.",
                    });
                  }}
                >
                  <Trash2 className="mr-1.5 h-4 w-4" strokeWidth={1.5} /> Abrir
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
