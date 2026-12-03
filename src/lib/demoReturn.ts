/**
 * @file Adónde vuelve la persona al cerrar sesión. En una demo, a la página de esa demo
 * (para entrar con otro rol); en un box real, a Iniciar sesión.
 */
import { sessionStore } from "@/lib/storage/session";

const KEY = "kf_demo_return";
/** Destino del último cierre de sesión (lo usa también el control "sin sesión → login"). */
let pendingTarget: string | null = null;

/** Para AppLayout: adónde ir cuando ya no hay sesión (la demo si se acaba de cerrar una sesión de demo). */
export function consumeLogoutTarget(): string {
  const to = pendingTarget ?? "/login";
  pendingTarget = null;
  return to;
}

/** La guarda la página de la demo al entrar (ej. "/demo/oldschool"). */
export function rememberDemoReturn(path: string): void {
  try {
    window.localStorage.setItem(KEY, path);
  } catch {
    /* sin almacenamiento: se vuelve a Iniciar sesión */
  }
}

/** Llamar ANTES de logout(): la página de la demo si la sesión es de demo; si no, /login. */
export function logoutDestination(): string {
  try {
    const path = window.localStorage.getItem(KEY);
    if (sessionStore.read()?.cloud) {
      window.localStorage.removeItem(KEY);
      return "/login";
    }
    if (path && /^\/demo(\/[a-z]+)?$/.test(path)) return (pendingTarget = path);
  } catch {
    /* nada */
  }
  return "/login";
}
