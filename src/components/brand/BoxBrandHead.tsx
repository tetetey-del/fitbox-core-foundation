import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { applyBoxBrand, readBoxBrand, saveBoxBrand } from "@/lib/boxBrand";

/**
 * Ícono con el que el servidor mandó la página. Safari arma "Añadir a pantalla de inicio" con el
 * ícono de la carga inicial: si cambiarlo después no basta, hay que recargar una vez.
 * Se lee al cargar este archivo, antes de que nada lo cambie.
 */
const serverIcon: string | null =
  typeof document === "undefined"
    ? null
    : (document.head.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href") ?? null);

const RELOAD_KEY = "kf_brand_reload";

/** iPhone o iPad en Safari, sin la app instalada (en la app instalada el ícono ya está puesto). */
function isIosBrowser(): boolean {
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

/**
 * Mantiene en la página el nombre y el ícono del box (para instalar la app con su marca).
 * Con sesión de un box real usa ese box; si no, el último box por el que se entró (link o invitación).
 * Si la página llegó del servidor con el ícono de Kinflow (por ejemplo, al crear la cuenta desde la
 * invitación), en el iPhone se recarga una sola vez para que al instalarla salga el logo del box.
 */
export function BoxBrandHead() {
  const { session, currentTenant } = useAuth();
  const slug = currentTenant?.slug;
  const name = currentTenant?.name;
  const color = currentTenant?.brandColor;
  const icon = currentTenant?.appIcon?.["180"];

  useEffect(() => {
    if (session?.cloud && currentTenant && slug && name) {
      saveBoxBrand({ slug, name, brandColor: color, appIcon: currentTenant.appIcon });
      if (icon && serverIcon !== icon && isIosBrowser()) {
        try {
          // Una vez por pestaña: si el servidor no pudo leer la marca, no recargar en bucle.
          if (sessionStorage.getItem(RELOAD_KEY) !== icon) {
            sessionStorage.setItem(RELOAD_KEY, icon);
            window.location.reload();
          }
        } catch {
          /* sin almacenamiento: no se recarga */
        }
      }
    } else {
      applyBoxBrand(readBoxBrand());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.cloud, slug, name, color, icon]);

  return null;
}
