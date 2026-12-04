import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { notifyDataChanged } from "@/lib/data-bus";
import {
  WEEKDAY_LABEL,
  setFixedSlots,
  slotKey,
  weeklySlots,
} from "@/lib/services/fixedSlots.service";
import { hasMultipleLocations, locationName } from "@/lib/services/locations.service";
import type { FixedSlot } from "@/types";

/**
 * Elegir los turnos fijos de un socio: los horarios de la semana del gimnasio, agrupados por día,
 * con cuántos lugares quedan. Los llenos no se pueden elegir.
 */
export function FixedSlotsPicker({
  value,
  onChange,
  max,
  userId,
}: {
  value: FixedSlot[];
  onChange: (v: FixedSlot[]) => void;
  /** Días por semana del plan (0 o vacío = sin límite). */
  max?: number;
  userId: string;
}) {
  const slots = useMemo(() => weeklySlots(userId), [userId]);
  const chosen = new Set(value.map(slotKey));
  const multi = hasMultipleLocations();
  const limit = max && max > 0 ? max : null;

  if (slots.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
        Todavía no hay clases programadas en las próximas semanas. Genera el horario en Clases y
        vuelve a elegir sus turnos.
      </p>
    );
  }

  const toggle = (s: (typeof slots)[number]) => {
    const key = s.key;
    if (chosen.has(key)) {
      onChange(value.filter((v) => slotKey(v) !== key));
      return;
    }
    if (limit && value.length >= limit) {
      toast.error(`Su plan es de ${limit} ${limit === 1 ? "día" : "días"} por semana`);
      return;
    }
    onChange([
      ...value,
      {
        templateId: s.templateId,
        weekday: s.weekday,
        startTime: s.startTime,
        locationId: s.locationId,
      },
    ]);
  };

  const byDay = new Map<number, typeof slots>();
  slots.forEach((s) => byDay.set(s.weekday, [...(byDay.get(s.weekday) ?? []), s]));

  return (
    <div className="space-y-3">
      <div className="text-xs text-muted-foreground">
        {limit ? `Elegidos ${value.length} de ${limit}.` : `Elegidos ${value.length}.`} Al lado de
        cada horario, los lugares ocupados por turnos fijos.
      </div>
      {[...byDay.entries()].map(([day, list]) => (
        <div key={day}>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {WEEKDAY_LABEL[day]}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {list.map((s) => {
              const on = chosen.has(s.key);
              const full = !on && s.taken >= s.capacity;
              return (
                <button
                  key={s.key}
                  type="button"
                  disabled={full}
                  aria-pressed={on}
                  onClick={() => toggle(s)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    on
                      ? "border-[var(--brand)] bg-[color-mix(in_srgb,var(--brand)_15%,transparent)]"
                      : "border-border hover:border-foreground/40"
                  }`}
                >
                  {on && <Check className="h-3 w-3" strokeWidth={2.5} />}
                  <span className="font-medium">{s.startTime}</span>
                  <span>{s.templateName}</span>
                  {multi && s.locationId !== undefined && (
                    <span className="text-muted-foreground">· {locationName(s.locationId)}</span>
                  )}
                  <span className={`ml-0.5 ${full ? "text-destructive" : "text-muted-foreground"}`}>
                    {full ? "lleno" : `${s.taken + (on ? 1 : 0)}/${s.capacity}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Cambiar los turnos fijos de un socio (desde su ficha). */
export function EditFixedSlotsDialog({
  open,
  onOpenChange,
  membershipId,
  userId,
  initial,
  max,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  membershipId: string;
  userId: string;
  initial: FixedSlot[];
  max?: number;
}) {
  const [value, setValue] = useState<FixedSlot[]>(initial);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setValue(initial);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Turnos fijos</DialogTitle>
        </DialogHeader>
        <FixedSlotsPicker value={value} onChange={setValue} max={max} userId={userId} />
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={() => {
              setFixedSlots(membershipId, value);
              notifyDataChanged();
              toast.success("Turnos guardados");
              onOpenChange(false);
            }}
          >
            Guardar turnos
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
