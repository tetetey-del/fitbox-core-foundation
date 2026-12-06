import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Upload, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { tenantsRepo } from "@/lib/storage/repositories/tenants.repo";
import { notifyDataChanged } from "@/lib/data-bus";
import { THEMES, DEFAULT_THEME_ID, applyTheme, getTheme } from "@/lib/themes";
import type { ThemeId } from "@/types";
import { cn } from "@/lib/utils";
import { MAX_LOGO_BYTES } from "@/lib/constants";
import { compressImage, dataUrlBytes } from "@/lib/image";
import { APP_ICON_VERSION, sameAppIconStyle, uploadAppIcons, type AppIconStyle } from "@/lib/boxBrand";
import { AppIconEditor } from "./AppIconEditor";
import { isCloudSession } from "@/lib/cloud/bookings";
import { planAllows } from "@/lib/plans";
import { ProBadge } from "@/components/plan/UpgradeDialog";
import { currentTerms } from "@/lib/placeTerms";

export function AppearanceSection() {
  const { currentTenant, refresh } = useAuth();
  const [themeId, setThemeId] = useState<ThemeId>(currentTenant?.themeId ?? DEFAULT_THEME_ID);
  const [brandColor, setBrandColor] = useState(currentTenant?.brandColor ?? "#14B8A6");
  const [logo, setLogo] = useState<string | undefined>(currentTenant?.logo);
  const [iconStyle, setIconStyle] = useState<AppIconStyle>(currentTenant?.appIconStyle ?? {});
  const fileRef = useRef<HTMLInputElement>(null);
  // Starter: logo sí, colores y temas propios no (son del plan Pro).
  const ownColors = planAllows(currentTenant, "themes");

  useEffect(() => {
    setThemeId(currentTenant?.themeId ?? DEFAULT_THEME_ID);
    setBrandColor(currentTenant?.brandColor ?? "#14B8A6");
    setLogo(currentTenant?.logo);
    setIconStyle(currentTenant?.appIconStyle ?? {});
  }, [currentTenant]);

  const onFile = async (file?: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await compressImage(file, { maxDimension: 512 });
      if (dataUrlBytes(dataUrl) > MAX_LOGO_BYTES) {
        toast.error("El logo pesa demasiado incluso tras comprimir");
        return;
      }
      setLogo(dataUrl);
      setIconStyle({});
    } catch {
      toast.error("No se pudo procesar la imagen");
    }
  };

  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!currentTenant) return;
    setSaving(true);
    let appIcon = currentTenant.appIcon;
    // Box real: con el logo se generan los íconos de la app que instalan los socios.
    const iconChanged =
      logo !== currentTenant.logo ||
      !sameAppIconStyle(iconStyle, currentTenant.appIconStyle) ||
      (logo && appIcon?.v !== APP_ICON_VERSION);
    if (isCloudSession() && iconChanged) {
      try {
        appIcon = logo ? await uploadAppIcons(currentTenant.id, logo, iconStyle) : undefined;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "No se pudieron generar los íconos de la app");
      }
    }
    tenantsRepo.update(currentTenant.id, { themeId, brandColor, logo, appIcon, appIconStyle: iconStyle });
    if (ownColors) applyTheme(themeId, brandColor);
    toast.success("Apariencia actualizada", {
      description: isCloudSession() && logo && appIcon ? "La app de tus socios ya usa tu logo." : undefined,
    });
    notifyDataChanged();
    refresh();
    setSaving(false);
  };

  return (
    <section id="apariencia" className="scroll-mt-20 space-y-4 rounded-lg border border-border bg-card p-6">
      <div>
        <h2 className="text-base font-semibold">Apariencia</h2>
        <p className="text-sm text-muted-foreground">
          Tema visual, color de acento y logo del {currentTerms().place}.
        </p>
      </div>

      {!ownColors && (
        <div className="rounded-md border border-border p-3">
          <div className="flex items-center gap-2 text-sm font-medium">Tus colores y temas <ProBadge /></div>
          <p className="mt-1 text-xs text-muted-foreground">
            En el plan Starter la app usa los colores de Kinflow con tu logo. Con el plan Pro eliges el tema y el color de tu {currentTerms().place}.
          </p>
        </div>
      )}

      {ownColors && <div className="space-y-2">
        <Label className="text-xs text-muted-foreground">Tema</Label>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {THEMES.map((t) => {
            const selected = t.id === themeId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setThemeId(t.id)}
                aria-pressed={selected}
                className={cn(
                  "text-left rounded-lg border p-3 transition-colors",
                  selected ? "border-foreground ring-2 ring-foreground/20" : "border-border hover:border-foreground/40",
                )}
              >
                <div
                  className="h-16 rounded-md border flex items-center gap-1 p-2"
                  style={{
                    backgroundColor: t.vars.background,
                    borderColor: t.vars.border,
                  }}
                >
                  <div
                    className="h-full w-1/2 rounded"
                    style={{ backgroundColor: t.vars.card }}
                  />
                  {/* El botón con el color real de los botones del tema; al lado, el acento si es otro. */}
                  <div
                    className="h-4 w-8 rounded"
                    title="Botones"
                    style={{ backgroundColor: t.vars.primary }}
                  />
                  {t.previewAccent.toLowerCase() !== t.vars.primary.toLowerCase() && (
                    <div
                      className="ml-1 h-3 w-3 rounded-full"
                      title="Acento"
                      style={{ backgroundColor: t.previewAccent }}
                    />
                  )}
                </div>
                <div className="mt-2 text-sm font-medium">{t.name}</div>
                <div className="text-xs text-muted-foreground">{t.description}</div>
              </button>
            );
          })}
        </div>
      </div>}

      <div className="grid gap-4 sm:grid-cols-2">
        {ownColors && <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Color de acento</Label>
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label="Color de acento"
              value={brandColor}
              onChange={(e) => setBrandColor(e.target.value)}
              className="h-10 w-14 rounded-md border border-border bg-background cursor-pointer"
            />
            <Input value={brandColor} onChange={(e) => setBrandColor(e.target.value)} />
          </div>
          <p className="text-xs text-muted-foreground">
            Por defecto usa {getTheme(themeId).previewAccent} del tema.
          </p>
        </div>}

        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Logo</Label>
          <div className="flex items-center gap-3">
            {logo ? (
              <img src={logo} alt="Logo actual" className="h-12 w-12 rounded-md border border-border object-cover" />
            ) : (
              <div className="h-12 w-12 rounded-md border border-dashed border-border" />
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => onFile(e.target.files?.[0])}
            />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4 mr-2" strokeWidth={1.5} />
              Subir
            </Button>
            {logo && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setLogo(undefined)}
                aria-label="Quitar logo"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Máx. 300 KB. PNG o JPG; mejor con fondo transparente. Es también el ícono de la app que instalan tus socios.
          </p>
        </div>
      </div>

      {logo && (
        <AppIconEditor
          logo={logo}
          style={iconStyle}
          onChange={setIconStyle}
          boxName={currentTenant?.name ?? `Tu ${currentTerms().place}`}
          brandColor={brandColor}
        />
      )}

      <Button onClick={save} disabled={saving}>{saving ? "Guardando…" : "Guardar apariencia"}</Button>
    </section>
  );
}
