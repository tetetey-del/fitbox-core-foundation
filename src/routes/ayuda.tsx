import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Download, Lightbulb } from "lucide-react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useTerms } from "@/lib/placeTerms";
import {
  helpContent,
  type HelpAudience,
  type HelpBlock,
  type HelpSection,
} from "@/lib/help/content";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/ayuda")({
  head: () => ({ meta: [{ title: "Ayuda — Kinflow" }] }),
  component: HelpPage,
});

const AUDIENCE_LABEL: Record<HelpAudience, string> = {
  owner: "Para el dueño",
  coach: "Para coaches",
  member: "Para socios",
};

/** **negrita** → <strong>. */
function rich(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold text-foreground">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

function Block({ b }: { b: HelpBlock }) {
  switch (b.type) {
    case "p":
      return <p className="text-sm leading-relaxed text-muted-foreground">{rich(b.text)}</p>;
    case "steps":
      return (
        <ol className="space-y-2">
          {b.items.map((it, i) => (
            <li key={i} className="flex gap-3 text-sm leading-relaxed text-muted-foreground">
              <span
                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
                style={{ backgroundColor: "var(--brand)", color: "var(--brand-foreground)" }}
              >
                {i + 1}
              </span>
              <span>{rich(it)}</span>
            </li>
          ))}
        </ol>
      );
    case "list":
      return (
        <ul className="space-y-2">
          {b.items.map((it, i) => (
            <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-muted-foreground">
              <span
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: "var(--brand)" }}
              />
              <span>{rich(it)}</span>
            </li>
          ))}
        </ul>
      );
    case "tip":
      return (
        <div className="help-tip flex gap-2.5 rounded-md border border-border bg-muted/40 p-3 text-sm leading-relaxed text-muted-foreground">
          <Lightbulb
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
            style={{ color: "var(--brand)" }}
          />
          <span>{rich(b.text)}</span>
        </div>
      );
    case "img":
      return (
        <figure className={cn("help-img", b.phone ? "max-w-[260px]" : "max-w-full")}>
          <a href={b.src} target="_blank" rel="noreferrer" title="Ver en grande">
            <img
              src={b.src}
              alt={b.alt}
              className={cn(
                "h-auto max-w-full rounded-lg border border-border shadow-sm",
                b.phone && "w-full",
              )}
            />
          </a>
          <figcaption className="mt-1.5 text-xs text-muted-foreground">{b.alt}</figcaption>
        </figure>
      );
  }
}

function Section({ s, n }: { s: HelpSection; n: number }) {
  return (
    <section
      id={s.id}
      className="help-section scroll-mt-20 space-y-4 rounded-lg border border-border bg-card p-5 sm:p-6"
    >
      <div>
        <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {n}
        </div>
        <h2 className="text-lg font-semibold">{s.title}</h2>
      </div>
      {s.blocks.map((b, i) => (
        <Block key={i} b={b} />
      ))}
    </section>
  );
}

function HelpPage() {
  const { currentUser, currentTenant } = useAuth();
  const t = useTerms();
  const role = currentUser?.role;
  // El dueño ve los tres manuales (para entender qué ven su equipo y sus socios); el coach, el suyo
  // y el de socios; el socio, solo el suyo.
  const audiences: HelpAudience[] =
    role === "admin"
      ? ["owner", "coach", "member"]
      : role === "coach"
        ? ["coach", "member"]
        : ["member"];
  // El rol llega después del primer render: hasta que alguien elija, se muestra el manual de su rol.
  const [picked, setAudience] = useState<HelpAudience | null>(null);
  const audience: HelpAudience = picked && audiences.includes(picked) ? picked : audiences[0];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const content = useMemo(() => helpContent(t), [t.word]);

  // Si se entra con #seccion (desde el botón "?" de cada pantalla), se elige el manual que la tiene.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id || !role) return;
    const found = audiences.find((a) => content[a].some((s) => s.id === id));
    if (found) {
      setAudience(found);
      // Se espera a que carguen las capturas de arriba para que el salto no quede corrido.
      setTimeout(async () => {
        await Promise.all(
          [...document.querySelectorAll<HTMLImageElement>(".help-page img")].map((im) =>
            im.complete
              ? null
              : new Promise((r) => {
                  im.addEventListener("load", r, { once: true });
                  im.addEventListener("error", r, { once: true });
                }),
          ),
        );
        document.getElementById(id)?.scrollIntoView({ block: "start" });
      }, 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.word, role]);

  if (!currentUser) return <AppLayout>{null}</AppLayout>;
  const sections = content[audience];
  const boxName = currentTenant?.name ?? "Kinflow";

  return (
    <AppLayout>
      <div className="help-page mx-auto max-w-3xl">
        <div className="print:hidden">
          <PageHeader
            title="Ayuda"
            description={
              audience === "owner"
                ? `Cómo usar Kinflow en ${boxName}, paso a paso.`
                : audience === "coach"
                  ? "Lo que necesitas para tus clases."
                  : `Cómo usar la app de ${boxName}.`
            }
          >
            <Button
              variant="outline"
              size="sm"
              className="print:hidden"
              onClick={() => window.print()}
            >
              <Download className="mr-1.5 h-4 w-4" strokeWidth={1.5} />
              Descargar PDF
            </Button>
          </PageHeader>
        </div>

        {audiences.length > 1 && (
          <div
            className="mb-6 flex flex-wrap gap-2 print:hidden"
            role="tablist"
            aria-label="Manual"
          >
            {audiences.map((a) => (
              <button
                key={a}
                type="button"
                role="tab"
                aria-selected={audience === a}
                onClick={() => {
                  setAudience(a);
                  window.scrollTo({ top: 0 });
                }}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  audience === a
                    ? "border-foreground bg-foreground text-background"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {AUDIENCE_LABEL[a]}
              </button>
            ))}
          </div>
        )}

        {/* Título para el PDF */}
        <div className="mb-6 hidden print:block">
          <div className="text-2xl font-semibold">
            {boxName} · Manual{" "}
            {audience === "owner"
              ? "del dueño"
              : audience === "coach"
                ? "para coaches"
                : "para socios"}
          </div>
          <div className="text-sm">Kinflow · kinflow.es</div>
        </div>

        <nav
          aria-label="Índice"
          className="help-index mb-6 rounded-lg border border-border bg-card p-5"
        >
          <div className="mb-3 text-sm font-semibold">Índice</div>
          <ol className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="group block text-sm">
                  <span className="font-medium group-hover:underline">
                    {i + 1}. {s.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">{s.summary}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="space-y-5">
          {sections.map((s, i) => (
            <Section key={s.id} s={s} n={i + 1} />
          ))}
        </div>

        <p className="mt-8 text-center text-xs text-muted-foreground print:hidden">
          ¿No encuentras lo que buscas?{" "}
          {role === "admin"
            ? "Escríbenos desde Configuración → ¿Necesitas ayuda?"
            : `Pregunta en tu ${t.place}.`}
        </p>
      </div>
    </AppLayout>
  );
}
