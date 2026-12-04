import { useState } from "react";
import { toast } from "sonner";
import { CalendarOff, Plus, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import type { ClassTemplate, User } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/contexts/AuthContext";
import { notifyDataChanged, useDataVersion } from "@/lib/data-bus";
import { formatLongDay, toDateKey } from "@/lib/date";
import { classSessionsRepo } from "@/lib/storage/repositories/classSessions.repo";
import {
  addSpecialSession,
  closeDays,
  datesBetween,
  specialSessionsOn,
  listClosedDays,
  reopenDay,
} from "@/lib/services/closedDays.service";
import { currentTerms } from "@/lib/placeTerms";

/**
 * Clases → Días cerrados: festivos y vacaciones. Cerrar un día cancela sus clases
 * (avisa y devuelve créditos) y queda bloqueado para que no se vuelvan a generar.
 */
type Props = {
  templates: ClassTemplate[];
  coaches: Pick<User, "id" | "name">[];
};

export function ClosedDaysManager({ templates, coaches }: Props) {
  useDataVersion();
  const { currentUser } = useAuth();
  const today = toDateKey(new Date());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [post, setPost] = useState(true);
  const upcoming = listClosedDays(today);
  const [addFor, setAddFor] = useState<string | null>(null);
  const tplName = (id: string) => templates.find((t) => t.id === id)?.name ?? "Clase";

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
                  {specialSessionsOn(d.date).map((s) => (
                    <div key={s.id} className="text-xs" style={{ color: "var(--brand)" }}>
                      Clase especial: {tplName(s.templateId)} · {s.startTime}
                    </div>
                  ))}
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-1">
                  <Button size="sm" variant="outline" onClick={() => setAddFor(d.date)}>
                    <Plus className="mr-1.5 h-4 w-4" strokeWidth={1.5} /> Agregar clase
                  </Button>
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
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <SpecialClassDialog
        date={addFor}
        onClose={() => setAddFor(null)}
        templates={templates}
        coaches={coaches}
      />
    </div>
  );
}

/** Agregar una clase suelta en un día cerrado: el resto del día sigue cerrado. */
function SpecialClassDialog({
  date,
  onClose,
  templates,
  coaches,
}: Props & { date: string | null; onClose: () => void }) {
  const [templateId, setTemplateId] = useState("");
  const [startTime, setStartTime] = useState("10:00");
  const [coachId, setCoachId] = useState("");
  const [capacity, setCapacity] = useState("");
  const tpl = templates.find((t) => t.id === templateId);

  const save = () => {
    if (!date || !tpl) return toast.error("Elige el tipo de clase");
    const cap = Number(capacity);
    const s = addSpecialSession({
      date,
      templateId: tpl.id,
      startTime,
      coachId: coachId || undefined,
      capacity: cap > 0 ? cap : undefined,
    });
    if (!s) return toast.error("No se pudo crear la clase");
    notifyDataChanged();
    toast.success("Clase agregada", {
      description: "Los socios ya la ven en el calendario y pueden reservarla.",
    });
    setTemplateId("");
    setCoachId("");
    setCapacity("");
    onClose();
  };

  return (
    <Dialog open={!!date} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Agregar una clase</DialogTitle>
          <DialogDescription className="first-letter:uppercase">
            {date ? formatLongDay(date) : ""}. Solo se abre esta clase; el resto del día sigue
            cerrado.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Clase</Label>
            <Select
              value={templateId}
              onValueChange={(v) => {
                setTemplateId(v);
                const t = templates.find((x) => x.id === v);
                if (t?.defaultCoachId && !coachId) setCoachId(t.defaultCoachId);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Elige el tipo de clase" />
              </SelectTrigger>
              <SelectContent>
                {templates.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Hora</Label>
              <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Cupo</Label>
              <Input
                type="number"
                min={1}
                value={capacity}
                placeholder={tpl ? String(tpl.defaultCapacity) : ""}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Coach</Label>
            <Select value={coachId} onValueChange={setCoachId}>
              <SelectTrigger>
                <SelectValue placeholder="Sin asignar" />
              </SelectTrigger>
              <SelectContent>
                {coaches.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {tpl && (
            <p className="text-xs text-muted-foreground">Dura {tpl.durationMinutes} minutos.</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={!templateId || !startTime}>
            Agregar clase
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
