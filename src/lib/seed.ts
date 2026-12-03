import { tenantsRepo } from "./storage/repositories/tenants.repo";
import { createUserInTenant } from "./storage/repositories/users.repo";
import { classTemplatesRepoFor } from "./storage/repositories/classTemplates.repo";
import { locationsRepoFor } from "@/lib/storage/repositories/locations.repo";
import { classSessionsRepoFor } from "./storage/repositories/classSessions.repo";
import { bookingsRepoFor } from "./storage/repositories/bookings.repo";
import { checkinsRepoFor } from "./storage/repositories/checkins.repo";
import { membershipPlansRepoFor } from "./storage/repositories/membershipPlans.repo";
import { membershipsRepoFor } from "./storage/repositories/memberships.repo";
import { paymentsRepoFor } from "./storage/repositories/payments.repo";
import { exercisesRepoFor } from "./storage/repositories/exercises.repo";
import { personalRecordsRepoFor } from "./storage/repositories/personalRecords.repo";
import { postsRepoFor } from "./storage/repositories/posts.repo";
import { notificationsRepoFor } from "./storage/repositories/notifications.repo";
import { seedWod } from "./services/wods.service";
import { superAdminsStore } from "./storage/superadmins";
import { DEFAULT_EXERCISES } from "./services/prs.service";
import { addDays, addMonths, startOfWeek, toDateKey } from "./date";
import { buildKey, get, isBrowser, remove, set } from "./storage/db";
import { sessionStore } from "./storage/session";
import { superSessionStore } from "./storage/superadmins";
import { notifyDataChanged } from "./data-bus";
import { hashPassword } from "./crypto";
import { usersRepoFor } from "./storage/repositories/users.repo";
import { createInvitation } from "./services/invitations.service";
import type { ClassTemplate, Exercise, MembershipPlan, PaymentMethod, PostType, Tenant, ThemeId, User, UserProfile, WodBlock } from "@/types";
import { DEFAULT_MODULES } from "@/types";
import { OLDSCHOOL_LOGO } from "./demoLogos";

const SEEDED_KEY = buildKey(null, "seeded");
const DEMO_CLEARED_KEY = buildKey(null, "demo_cleared");
/** Versión del gimnasio de demo. Si cambia, los navegadores con la demo vieja se vuelven a sembrar. */
const DEMO_VERSION_KEY = buildKey(null, "demo_version");
const DEMO_VERSION = 13;
/** Semana (lunes) en la que se armó la demo. Si cambió, se vuelve a armar para que siempre haya clases en la semana actual. */
const DEMO_WEEK_KEY = buildKey(null, "demo_week");
const currentWeekKey = () => toDateKey(startOfWeek(new Date()));

/** ¿La demo guardada en este navegador está al día (versión y semana)? */
function demoIsCurrent(seeded: boolean): boolean {
  const version = get<number>(DEMO_VERSION_KEY, seeded ? 1 : 0);
  return seeded && version >= DEMO_VERSION && get<string>(DEMO_WEEK_KEY, "") === currentWeekKey();
}
/** Boxes de demos anteriores que se borran al actualizar: FitBox (v1) y versiones previas de Chia (v2 a v6). */
const OLD_DEMO_SLUGS = ["crossfit-norte", "box-sur", "chia-training", "ritmo-crossfit", "bora-crossfit"];
const OLD_SUPERADMIN_EMAILS = ["isaac@fitbox.io"];

export interface SeedResult {
  tenant: Tenant;
  owner: User;
  coaches: User[];
  members: User[];
  users: User[];
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Generador pseudoaleatorio con semilla: la demo sale igual en todos los navegadores. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Gimnasio de demo: Chia Training (en euros, pensada para mostrar en España) ----

const CHIA = {
  name: "Chia Training",
  domain: "kinflow.app",
  // La demo usa los colores de Kinflow; cada box elige los suyos en Configuración → Apariencia.
  brandColor: "#14B8A6",
  themeId: "flow" as ThemeId,
  owner: { name: "Marta Vidal", email: "marta@kinflow.app" },
  coaches: [
    { key: "lucas", name: "Lucas", email: "lucas@kinflow.app" },
    { key: "ana", name: "Ana", email: "ana@kinflow.app" },
    { key: "paula", name: "Paula", email: "paula@kinflow.app" },
  ],
};

/**
 * Planes en euros. Precios orientativos de un box en España (2026): el pase libre suele estar entre 100 y 110 €.
 * La clase individual suele cobrarse entre 15 y 20 €.
 * `priceMonthly` es el precio de cada período (6 meses en el semestral, 12 en el anual).
 */
const CHIA_PLANS: Array<{ key: string; name: string; price: number; type: "credits" | "unlimited"; credits?: number; months?: number; perWeek: number; once?: boolean; programs?: boolean }> = [
  { key: "prueba", name: "Clase de prueba", price: 0, type: "credits", credits: 1, perWeek: 1, once: true },
  { key: "suelta", name: "Clase individual", price: 18, type: "credits", credits: 1, perWeek: 1 },
  { key: "8", name: "8 clases · 2 por semana", price: 69, type: "credits", credits: 8, perWeek: 2 },
  { key: "12", name: "12 clases · 3 por semana", price: 85, type: "credits", credits: 12, perWeek: 3 },
  { key: "16", name: "16 clases · 4 por semana", price: 95, type: "credits", credits: 16, perWeek: 4 },
  { key: "libre", name: "Pase libre", price: 105, type: "unlimited", perWeek: 5, programs: true },
  { key: "semestral", name: "Pase libre semestral (-10%)", price: 567, type: "unlimited", months: 6, perWeek: 5, programs: true },
  { key: "anual", name: "Pase libre anual (-15%)", price: 1071, type: "unlimited", months: 12, perWeek: 5, programs: true },
];

/** Socios de la demo: plan, horario preferido y hace cuánto renovaron. */
interface ChiaMemberDef {
  name: string;
  email: string;
  plan: string;
  times: string[];
  startedDaysAgo: number;
  method: PaymentMethod;
  /** Hace cuántos días se hizo socio (para "altas del mes"). */
  joinedDaysAgo?: number;
}

const CHIA_MEMBERS: ChiaMemberDef[] = [
  { name: "Sofía Martínez", email: "sofia@kinflow.app", plan: "12", times: ["19:00", "18:00"], startedDaysAgo: 24, method: "transferencia" },
  { name: "Pablo Gómez", email: "pablo@kinflow.app", plan: "libre", times: ["07:00", "06:00"], startedDaysAgo: 10, method: "transferencia" },
  { name: "Laura López", email: "laura@kinflow.app", plan: "8", times: ["08:00", "17:00"], startedDaysAgo: 27, method: "efectivo" },
  { name: "Álvaro Ríos", email: "alvaro@kinflow.app", plan: "semestral", times: ["18:00", "20:00"], startedDaysAgo: 60, method: "transferencia" },
  { name: "Carmen Fernández", email: "carmen@kinflow.app", plan: "16", times: ["09:00", "10:00"], startedDaysAgo: 14, method: "tarjeta" },
  { name: "Tomás Herrera", email: "tomas@kinflow.app", plan: "anual", times: ["06:00", "12:00"], startedDaysAgo: 120, method: "transferencia" },
  { name: "Lucía Serra", email: "lucia@kinflow.app", plan: "12", times: ["17:00", "19:00"], startedDaysAgo: 5, method: "efectivo" },
  { name: "Sergio Sastre", email: "sergio@kinflow.app", plan: "libre", times: ["19:00", "20:00"], startedDaysAgo: 18, method: "tarjeta" },
  { name: "Irene Pons", email: "irene@kinflow.app", plan: "8", times: ["10:00", "09:00"], startedDaysAgo: 2, method: "transferencia" },
  { name: "Adrián Molina", email: "adrian@kinflow.app", plan: "16", times: ["07:00", "18:00"], startedDaysAgo: 21, method: "transferencia" },
  { name: "Marina Castro", email: "marina@kinflow.app", plan: "12", times: ["08:00", "17:00"], startedDaysAgo: 29, method: "efectivo" },
  { name: "David Ruiz", email: "david@kinflow.app", plan: "libre", times: ["12:00", "18:00"], startedDaysAgo: 8, method: "tarjeta" },
  { name: "Rocío Bauzà", email: "rocio@kinflow.app", plan: "prueba", times: ["19:00"], startedDaysAgo: 1, method: "efectivo", joinedDaysAgo: 1 },
  { name: "Hugo Vera", email: "hugo@kinflow.app", plan: "suelta", times: ["12:00"], startedDaysAgo: 3, method: "efectivo", joinedDaysAgo: 3 },
];

const FIRST_NAMES = ["Julia", "Mateo", "Carolina", "Alejandro", "Elena", "Daniel", "Nuria", "Ignacio", "Andrea", "Gonzalo", "Cristina", "Joaquín", "Silvia", "Marcos", "Victoria", "Raúl", "Paula", "Rubén", "Alba", "Iván", "Carla", "Óscar", "Beatriz", "Jorge", "Noelia", "Bruno", "Marta", "Miguel", "Lorena", "Diego"];
const LAST_NAMES = ["Pérez", "García", "Vega", "Romero", "Suárez", "Moreno", "Medina", "Navarro", "Torres", "Ortega", "Cabrera", "Domínguez", "Gil", "Ramos", "Vidal", "Serra", "Ferrer", "Rosselló", "Mas", "Bosch"];
const CLASS_TIMES = ["06:00", "07:00", "08:00", "09:00", "10:00", "12:00", "17:00", "18:00", "18:00", "19:00", "19:00", "20:00"];
const PLAN_MIX = ["8", "8", "12", "12", "12", "16", "16", "libre", "libre", "semestral", "anual", "12"];
const METHODS: PaymentMethod[] = ["transferencia", "transferencia", "efectivo", "tarjeta"];
const EXTRA_MEMBERS = 58;

/** Socios de la demo: los 12 con nombre propio más ~60 generados, para que el box se vea con vida. */
function chiaMemberDefs(): ChiaMemberDef[] {
  const rnd = seededRandom(1987);
  const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)];
  const extra: ChiaMemberDef[] = [];
  for (let i = 0; i < (P.extraMembers ?? EXTRA_MEMBERS); i++) {
    const first = P.firstNames[i % P.firstNames.length];
    const last = P.lastNames[(i * 7 + 3) % P.lastNames.length];
    const plan = pick(P.planMix ?? PLAN_MIX);
    const months = P.plans.find((p) => p.key === plan)?.months ?? 1;
    const times = P.classTimes ?? CLASS_TIMES;
    const t1 = pick(times);
    let t2 = pick(times);
    if (t2 === t1) t2 = times[(times.indexOf(t1) + 1) % times.length];
    extra.push({
      name: `${first} ${last}`,
      email: `${slugify(first)}.${slugify(last)}${i}@ejemplo.com`,
      plan,
      times: [t1, t2],
      startedDaysAgo: Math.floor(rnd() * 28 * months),
      method: pick(METHODS),
      joinedDaysAgo: rnd() < 0.08 ? Math.floor(rnd() * 20) : 30 + Math.floor(rnd() * 700),
    });
  }
  return [...P.members.map((m, i) => ({ ...m, joinedDaysAgo: m.joinedDaysAgo ?? 40 + i * 37 })), ...extra];
}

const DEMO_STREETS = ["C/ Sindicat", "C/ Blanquerna", "Av. Argentina", "C/ Fábrica", "C/ Manacor", "Passeig Mallorca", "C/ Aragó", "C/ Pere Garau"];
const DEMO_EMERGENCY = ["Graciela (madre)", "Jorge (padre)", "Pablo (pareja)", "Laura (hermana)", "Diego (hermano)", "Marta (pareja)"];

type DemoPost = { type: PostType; title: string; content: string; pinned?: boolean; daysAgo: number };
type DemoProduct = { name: string; description: string; price: number; category: "ropa" | "accesorios" | "suplementacion"; stock: number };
type DemoPlan = (typeof CHIA_PLANS)[number];

/** Versión de la demo por país: textos, nombres, precios y moneda. La app es la misma. */
interface DemoProfile {
  country: "es" | "ar";
  name: string;
  brandColor: string;
  themeId: ThemeId;
  currency: "EUR" | "ARS";
  timezone: string;
  owner: { name: string; email: string };
  coaches: { key: string; name: string; email: string }[];
  plans: DemoPlan[];
  members: ChiaMemberDef[];
  firstNames: string[];
  lastNames: string[];
  streets: string[];
  city: string;
  emergency: string[];
  phone: (i: number, variant: number) => string;
  idDoc: (i: number) => string;
  posts: DemoPost[];
  shop: DemoProduct[];
  challenges: { attendance: { title: string; description: string; goal?: number; badge?: string }; fran?: { title: string; description: string } };
  /** Entrenos del día propios (si no, la biblioteca de WODs de la demo). */
  wods?: WodSeedDef[];
  /** Rutina personalizada de ejemplo y a cuántas socias se asigna (si no, "Fuerza básica 4 semanas"). */
  program?: { title: string; description: string; weeks: number; level: "iniciacion" | "intermedio" | "avanzado"; sessions: { day: number; title: string; blocks: (w: number) => WodBlock[] }[]; assignTo: number };
  /** Textos de los avisos de ejemplo (entreno publicado y clase de la lista de espera). */
  notice?: { wodTitle: string; className: string };
  /** Horarios y planes para los socios generados (si no, los de España). */
  classTimes?: string[];
  planMix?: string[];
  /** Cuántos socios generados además de los con nombre (por defecto, 58). */
  extraMembers?: number;
  /** Plantillas y horario propios del box (si no, el horario estándar de la demo). */
  templates?: DemoTemplate[];
  weekday?: (d: number) => DemoSlot[];
  saturday?: DemoSlot[];
  /** Sedes del box (la primera es la principal). Los slots con `loc` van a otra sede. */
  locations?: { name: string; address?: string }[];
  /** Logo del box (ruta en /public). */
  logo?: string;
  /** Cómo se llama el lugar en la app (por defecto, gimnasio). */
  placeWord?: "gimnasio" | "box" | "centro" | "estudio";
}

type DemoTemplate = {
  key: string;
  name: string;
  type: ClassTemplate["type"];
  durationMinutes: number;
  defaultCapacity: number;
  color: string;
  /** Índice del coach (0, 1, 2) que da la clase por defecto. */
  coach?: number;
};
type DemoSlot = { time: string; tpl: string; coach?: number; minutes?: number; loc?: number };

const ES_POSTS: DemoPost[] = [
  { type: "aviso", title: "¡Bienvenidos a la app de Chia!", content: "Desde ahora reservas tus clases, ves tus marcas y te enteras de todo desde aquí. Instálala en el móvil: menú del navegador → Añadir a pantalla de inicio. ¡Nos vemos en el gimnasio!", pinned: true, daysAgo: 0 },
  { type: "aviso", title: "Festivo del lunes: horario especial", content: "El lunes abrimos de 9 a 13 con Funcional a las 9, Spinning a las 10 y Sala libre de 11 a 13. El martes volvemos al horario de siempre.", daysAgo: 1 },
  { type: "aviso", title: "Nueva Sala libre de mediodía", content: "Añadimos Sala libre de 12 a 14 de lunes a viernes para que entrenes a tu ritmo. Reserva tu plaza desde la app.", daysAgo: 3 },
  { type: "consejo", title: "Movilidad: 10 minutos que cambian tu sentadilla", content: "1) 2 min de tobillo contra la pared. 2) 2 min de 90/90 de cadera. 3) 2 min de sentadilla profunda con apoyo. 4) 2 min de apertura torácica. 5) 2 min de hombros con banda. Hazlo antes de cada clase de Funcional o CrossFit.", daysAgo: 5 },
  { type: "receta", title: "Batido post entreno", content: "300 ml de leche, 1 plátano, 2 cucharadas de avena, 1 cucharada de crema de cacahuete y canela. Bátelo y tómatelo en la media hora después de entrenar.", daysAgo: 8 },
  { type: "wod", title: "Benchmark del mes: Cindy", content: "AMRAP 20 min: 5 pull-ups, 10 push-ups, 15 air squats. Apunta tus rondas en la app para el ranking del mes.", daysAgo: 12 },
];
const ES_SHOP: DemoProduct[] = [
  { name: "Camiseta Chia", description: "Camiseta técnica con logo, tallas S a XL.", price: 25, category: "ropa", stock: 30 },
  { name: "Muñequeras", description: "Par de muñequeras negras.", price: 12, category: "accesorios", stock: 20 },
  { name: "Magnesio líquido", description: "Frasco de 250 ml.", price: 9, category: "accesorios", stock: 15 },
  { name: "Proteína whey 1 kg", description: "Sabor chocolate.", price: 35, category: "suplementacion", stock: 10 },
  { name: "Botella 750 ml", description: "Botella de acero inoxidable.", price: 15, category: "accesorios", stock: 8 },
  { name: "Sudadera Chia", description: "Sudadera negra con logo bordado.", price: 45, category: "ropa", stock: 12 },
];
const DEMO_ES: DemoProfile = {
  country: "es",
  name: CHIA.name,
  brandColor: CHIA.brandColor,
  themeId: CHIA.themeId,
  currency: "EUR",
  timezone: "Europe/Madrid",
  owner: CHIA.owner,
  coaches: CHIA.coaches,
  plans: CHIA_PLANS,
  members: CHIA_MEMBERS,
  firstNames: FIRST_NAMES,
  lastNames: LAST_NAMES,
  streets: DEMO_STREETS,
  city: "Palma",
  emergency: DEMO_EMERGENCY,
  phone: (i, v) =>
    v === 0
      ? `+34 6${String(10 + ((i * 37) % 89)).padStart(2, "0")} ${String(100 + ((i * 53) % 899))} ${String(100 + ((i * 71) % 899))}`
      : `+34 6${String(20 + ((i * 13) % 79))} ${String(200 + ((i * 17) % 799))} ${String(300 + ((i * 19) % 699))}`,
  idDoc: (i) => {
    const letters = "TRWAGMYFPDXBNJZSQVHLCKE";
    const num = 40000000 + i * 1234567;
    return `${num}${letters[num % 23]}`;
  },
  posts: ES_POSTS,
  shop: ES_SHOP,
  challenges: {
    attendance: { title: "12 clases este mes", description: "Ven al gimnasio 12 veces durante el reto y llévate la insignia." },
    fran: { title: "Baja tu Fran", description: "Registra tu mejor Fran, RX o escalado, durante el reto." },
  },
};

// ---- Demo de Argentina: Ritmo CrossFit (en pesos, con "vos"). Precios de referencia de Córdoba, fines de 2026. ----

const DEMO_AR: DemoProfile = {
  country: "ar",
  name: "Ritmo CrossFit",
  placeWord: "box",
  brandColor: "#14B8A6",
  themeId: "flow" as ThemeId,
  currency: "ARS",
  timezone: "America/Argentina/Cordoba",
  owner: { name: "Valeria Sosa", email: "valeria.ar@kinflow.app" },
  coaches: [
    { key: "lucas", name: "Nico", email: "nico.ar@kinflow.app" },
    { key: "ana", name: "Flor", email: "flor.ar@kinflow.app" },
    { key: "paula", name: "Juli", email: "juli.ar@kinflow.app" },
  ],
  plans: [
    { key: "prueba", name: "Clase de prueba", price: 0, type: "credits", credits: 1, perWeek: 1, once: true },
    { key: "suelta", name: "Clase suelta", price: 8000, type: "credits", credits: 1, perWeek: 1 },
    { key: "8", name: "8 clases · 2 por semana", price: 30000, type: "credits", credits: 8, perWeek: 2 },
    { key: "12", name: "12 clases · 3 por semana", price: 36000, type: "credits", credits: 12, perWeek: 3 },
    { key: "16", name: "16 clases · 4 por semana", price: 41000, type: "credits", credits: 16, perWeek: 4 },
    { key: "libre", name: "Pase libre", price: 46000, type: "unlimited", perWeek: 5, programs: true },
    { key: "semestral", name: "Pase libre semestral (-10%)", price: 248400, type: "unlimited", months: 6, perWeek: 5, programs: true },
    { key: "anual", name: "Pase libre anual (-15%)", price: 469200, type: "unlimited", months: 12, perWeek: 5, programs: true },
  ],
  members: [
    { name: "Sofía Romero", email: "sofi.ar@kinflow.app", plan: "12", times: ["19:00", "18:00"], startedDaysAgo: 24, method: "transferencia" },
    { name: "Martín Gómez", email: "martin.ar@kinflow.app", plan: "libre", times: ["07:00", "06:00"], startedDaysAgo: 10, method: "transferencia" },
    { name: "Valentina López", email: "valen.ar@kinflow.app", plan: "8", times: ["08:00", "17:00"], startedDaysAgo: 27, method: "efectivo" },
    { name: "Juan Pablo Ríos", email: "juanpi.ar@kinflow.app", plan: "semestral", times: ["18:00", "20:00"], startedDaysAgo: 60, method: "transferencia" },
    { name: "Camila Fernández", email: "cami.ar@kinflow.app", plan: "16", times: ["09:00", "10:00"], startedDaysAgo: 14, method: "tarjeta" },
    { name: "Tomás Herrera", email: "tomas.ar@kinflow.app", plan: "anual", times: ["06:00", "12:00"], startedDaysAgo: 120, method: "transferencia" },
    { name: "Lucía Benítez", email: "lucia.ar@kinflow.app", plan: "12", times: ["17:00", "19:00"], startedDaysAgo: 5, method: "efectivo" },
    { name: "Facundo Acosta", email: "facu.ar@kinflow.app", plan: "libre", times: ["19:00", "20:00"], startedDaysAgo: 18, method: "tarjeta" },
    { name: "Florencia Paz", email: "flopaz.ar@kinflow.app", plan: "8", times: ["10:00", "09:00"], startedDaysAgo: 2, method: "transferencia" },
    { name: "Agustín Molina", email: "agus.ar@kinflow.app", plan: "16", times: ["07:00", "18:00"], startedDaysAgo: 21, method: "transferencia" },
    { name: "Micaela Castro", email: "mica.ar@kinflow.app", plan: "12", times: ["08:00", "17:00"], startedDaysAgo: 29, method: "efectivo" },
    { name: "Federico Ruiz", email: "fede.ar@kinflow.app", plan: "libre", times: ["12:00", "18:00"], startedDaysAgo: 8, method: "tarjeta" },
    { name: "Rocío Vera", email: "rocio.ar@kinflow.app", plan: "prueba", times: ["19:00"], startedDaysAgo: 1, method: "efectivo", joinedDaysAgo: 1 },
    { name: "Gastón Medina", email: "gaston.ar@kinflow.app", plan: "suelta", times: ["12:00"], startedDaysAgo: 3, method: "efectivo", joinedDaysAgo: 3 },
  ],
  firstNames: ["Juli", "Mateo", "Carolina", "Santiago", "Rocío", "Facundo", "Paz", "Ignacio", "Milagros", "Gonzalo", "Antonella", "Joaquín", "Brenda", "Matías", "Victoria", "Lautaro", "Daniela", "Franco", "Josefina", "Ezequiel", "Carla", "Emiliano", "Belén", "Ramiro", "Aldana", "Bruno", "Celina", "Maximiliano", "Lourdes", "Diego"],
  lastNames: ["Pereyra", "Quiroga", "Vega", "Romero", "Suárez", "Aguirre", "Medina", "Navarro", "Paz", "Ojeda", "Cabrera", "Domínguez", "Giménez", "Luna", "Ibarra", "Correa", "Ledesma", "Villalba", "Godoy", "Bustos"],
  streets: ["Bv. San Juan", "Av. Colón", "Obispo Trejo", "Av. Hipólito Yrigoyen", "Belgrano", "Independencia", "Av. Vélez Sarsfield", "Rondeau"],
  city: "Córdoba",
  emergency: ["Graciela (mamá)", "Jorge (papá)", "Pablo (pareja)", "Laura (hermana)", "Diego (hermano)", "Marta (pareja)"],
  phone: (i, v) =>
    v === 0
      ? `+54 9 351 ${String(400 + ((i * 53) % 599))}-${String(1000 + ((i * 71) % 8999))}`
      : `+54 9 351 ${String(500 + ((i * 17) % 499))}-${String(2000 + ((i * 19) % 7999))}`,
  idDoc: (i) => String(30000000 + i * 1234567),
  posts: [
    { type: "aviso", title: "¡Bienvenidos a la app de Ritmo!", content: "Desde ahora reservás tus clases, ves tus marcas y te enterás de todo desde acá. Instalala en el celu: menú del navegador → Agregar a pantalla de inicio. ¡Nos vemos en el box!", pinned: true, daysAgo: 0 },
    { type: "aviso", title: "Feriado del lunes: horario especial", content: "El lunes abrimos de 9 a 13 con Funcional a las 9, Spinning a las 10 y Sala libre de 11 a 13. El martes volvemos al horario de siempre.", daysAgo: 1 },
    { type: "aviso", title: "Nuevo Open Box al mediodía", content: "Sumamos Open Box de 12 a 14 de lunes a viernes para que entrenes a tu ritmo. Reservá tu lugar desde la app.", daysAgo: 3 },
    { type: "consejo", title: "Movilidad: 10 minutos que cambian tu sentadilla", content: "1) 2 min de tobillo contra la pared. 2) 2 min de 90/90 de cadera. 3) 2 min de sentadilla profunda con apoyo. 4) 2 min de apertura torácica. 5) 2 min de hombros con banda. Hacelo antes de cada clase de Halterofilia.", daysAgo: 5 },
    { type: "receta", title: "Licuado post entreno", content: "300 ml de leche, 1 banana, 2 cucharadas de avena, 1 cucharada de mantequilla de maní y canela. Licuá y tomalo dentro de la media hora después del WOD.", daysAgo: 8 },
    { type: "wod", title: "Benchmark del mes: Cindy", content: "AMRAP 20 min: 5 pull-ups, 10 push-ups, 15 air squats. Anotá tus rondas en la app para el ranking del mes.", daysAgo: 12 },
  ],
  shop: [
    { name: "Remera Ritmo", description: "Remera técnica con logo, talles S a XL.", price: 25000, category: "ropa", stock: 30 },
    { name: "Muñequeras", description: "Par de muñequeras negras.", price: 9000, category: "accesorios", stock: 20 },
    { name: "Magnesio líquido", description: "Frasco de 250 ml.", price: 7000, category: "accesorios", stock: 15 },
    { name: "Proteína whey 1 kg", description: "Sabor chocolate.", price: 45000, category: "suplementacion", stock: 10 },
    { name: "Botella 750 ml", description: "Botella de acero inoxidable.", price: 12000, category: "accesorios", stock: 8 },
    { name: "Buzo Ritmo", description: "Buzo negro con logo bordado.", price: 45000, category: "ropa", stock: 12 },
  ],
  challenges: {
    attendance: { title: "12 clases este mes", description: "Vení al box 12 veces durante el reto y llevate la insignia." },
    fran: { title: "Bajá tu Fran", description: "Registrá tu mejor Fran, RX o escalado, durante el reto." },
  },
};

// ---- Demo personalizada para BORA (General Pico, La Pampa): sus clases, horarios, planes y color. ----

const BORA_TIME: Record<string, string> = {
  "06:00": "13:00", "07:00": "14:00", "08:00": "15:00", "09:00": "16:00", "10:00": "18:00",
  "12:00": "13:00", "17:00": "17:00", "18:00": "18:00", "19:00": "19:00", "20:00": "20:00",
};
const BORA_PLAN: Record<string, string> = {
  prueba: "prueba", suelta: "prueba", "8": "8", "12": "12", "16": "libre", libre: "libre", semestral: "libre", anual: "online",
};

const DEMO_BORA: DemoProfile = {
  ...DEMO_AR,
  name: "BORA CrossFit",
  placeWord: "box",
  brandColor: "#DDDE00",
  logo: "/demo/bora-logo.png",
  themeId: "dark-carbon" as ThemeId,
  timezone: "America/Argentina/Buenos_Aires",
  owner: { name: "Pau", email: "pau.bora@kinflow.app" },
  coaches: [
    { key: "lucas", name: "Nico", email: "nico.bora@kinflow.app" },
    { key: "ana", name: "Flor", email: "flor.bora@kinflow.app" },
    { key: "paula", name: "Juli", email: "juli.bora@kinflow.app" },
  ],
  plans: [
    { key: "prueba", name: "Clase de prueba", price: 0, type: "credits", credits: 1, perWeek: 1, once: true },
    { key: "8", name: "2 veces por semana", price: 28000, type: "credits", credits: 8, perWeek: 2 },
    { key: "12", name: "3 veces por semana", price: 34000, type: "credits", credits: 12, perWeek: 3 },
    { key: "libre", name: "Libre", price: 40000, type: "unlimited", perWeek: 5, programs: true },
    { key: "online", name: "Plan personalizado online", price: 22000, type: "credits", credits: 0, perWeek: 0, programs: true },
  ],
  members: DEMO_AR.members.map((m) => ({
    ...m,
    email: m.email.replace(".ar@", ".bora@"),
    plan: BORA_PLAN[m.plan] ?? "12",
    times: m.times.map((t) => BORA_TIME[t] ?? "19:00"),
  })),
  classTimes: ["13:00", "14:00", "15:00", "16:00", "18:00", "18:00", "19:00", "19:00", "20:00", "21:00"],
  planMix: ["8", "8", "12", "12", "12", "12", "libre", "libre", "libre", "online"],
  streets: ["Calle 105", "Calle 24", "Calle 22", "Calle 15", "Calle 20", "Av. San Martín", "Calle 9", "Calle 17"],
  city: "General Pico",
  phone: (i, v) =>
    v === 0
      ? `+54 9 2302 ${String(40 + ((i * 53) % 59))}-${String(1000 + ((i * 71) % 8999))}`
      : `+54 9 2302 ${String(50 + ((i * 17) % 49))}-${String(2000 + ((i * 19) % 7999))}`,
  posts: [
    { type: "aviso", title: "¡Bienvenidos a la app de BORA!", content: "Desde ahora reservás tus clases, ves tus marcas y te enterás de todo desde acá. Instalala en el celu: menú del navegador → Agregar a pantalla de inicio. ¡Nos vemos en el box!", pinned: true, daysAgo: 0 },
    { type: "aviso", title: "BORA cumple 10 años 🎉", content: "Lo festejamos con un WOD por equipos, música y algo rico después. Anotate en recepción o avisanos por WhatsApp. ¡Traé a quien quieras!", pinned: true, daysAgo: 1 },
    { type: "aviso", title: "Adultos: martes y jueves a las 10", content: "Entrenamiento adaptado, seguro y acompañado. Si tenés familiares o amigos que quieren arrancar, esta es la clase ideal.", daysAgo: 3 },
    { type: "aviso", title: "Open Box", content: "De lunes a viernes a las 17 y los sábados a las 10, el box está a tu disposición para entrenar a tu ritmo. Reservá tu lugar desde la app.", daysAgo: 4 },
    { type: "consejo", title: "Movilidad: 10 minutos que cambian tu sentadilla", content: "1) 2 min de tobillo contra la pared. 2) 2 min de 90/90 de cadera. 3) 2 min de sentadilla profunda con apoyo. 4) 2 min de apertura torácica. 5) 2 min de hombros con banda. Hacelo antes de cada clase.", daysAgo: 6 },
    { type: "wod", title: "Benchmark del mes: Cindy", content: "AMRAP 20 min: 5 pull-ups, 10 push-ups, 15 air squats. Anotá tus rondas en la app para el ranking del mes.", daysAgo: 12 },
  ],
  shop: [
    { name: "Remera BORA 10 años", description: "Remera técnica edición aniversario, talles S a XL.", price: 25000, category: "ropa", stock: 30 },
    { name: "Buzo BORA", description: "Buzo negro con logo bordado.", price: 45000, category: "ropa", stock: 12 },
    { name: "Muñequeras", description: "Par de muñequeras negras.", price: 9000, category: "accesorios", stock: 20 },
    { name: "Magnesio líquido", description: "Frasco de 250 ml.", price: 7000, category: "accesorios", stock: 15 },
    { name: "Proteína whey 1 kg", description: "Sabor chocolate.", price: 45000, category: "suplementacion", stock: 10 },
    { name: "Botella 750 ml", description: "Botella de acero inoxidable.", price: 12000, category: "accesorios", stock: 8 },
  ],
  templates: [
    { key: "crossfit", name: "CrossFit", type: "wod", durationMinutes: 60, defaultCapacity: 15, color: "#DDDE00", coach: 0 },
    { key: "funcional", name: "Funcional", type: "funcional", durationMinutes: 60, defaultCapacity: 15, color: "#A3E635", coach: 2 },
    { key: "adultos", name: "Adultos", type: "otro", durationMinutes: 60, defaultCapacity: 10, color: "#38BDF8", coach: 2 },
    { key: "openbox", name: "Open Box", type: "open_box", durationMinutes: 60, defaultCapacity: 15, color: "#94A3B8" },
  ],
  // Horario de BORA: L a V de 13 a 21 (Adultos martes y jueves a las 10) y sábados Open Box a las 10.
  weekday: (d) => [
    ...(d === 1 || d === 3 ? [{ time: "10:00", tpl: "adultos", coach: 2 }] : []),
    { time: "13:00", tpl: "crossfit", coach: 1 },
    { time: "14:00", tpl: "crossfit", coach: 1 },
    { time: "15:00", tpl: "funcional", coach: 2 },
    { time: "16:00", tpl: "crossfit", coach: 0 },
    { time: "17:00", tpl: "openbox" },
    { time: "18:00", tpl: "crossfit", coach: 0 },
    { time: "19:00", tpl: "crossfit", coach: 1 },
    { time: "20:00", tpl: "crossfit", coach: 0 },
    { time: "21:00", tpl: "crossfit", coach: 1 },
    // Segunda sede (Calle 24): tarde y noche.
    { time: "18:00", tpl: "crossfit", coach: 2, loc: 1 },
    { time: "19:00", tpl: "funcional", coach: 2, loc: 1 },
    { time: "20:00", tpl: "crossfit", coach: 2, loc: 1 },
  ],
  saturday: [{ time: "10:00", tpl: "openbox" }, { time: "10:00", tpl: "crossfit", coach: 2, loc: 1 }],
  locations: [
    { name: "Sede Calle 105", address: "Calle 105, General Pico" },
    { name: "Sede Calle 24", address: "Calle 24, General Pico" },
  ],
};

// ---- Demo personalizada para Old School Gym (Alcúdia, Mallorca): sus horarios, el Reto 6 semanas y su logo. ----
// Gimnasio pequeño de barrio, la mayoría alumnas. Horarios reales; qué clase va en cada hora y los precios son
// orientativos (se cambian en Configuración en un minuto).

const OS_CIRCUITO = "#F5C518";
const DEMO_OLDSCHOOL: DemoProfile = {
  ...DEMO_ES,
  name: "Old School Gym",
  placeWord: "gimnasio",
  brandColor: OS_CIRCUITO,
  logo: OLDSCHOOL_LOGO,
  themeId: "dark-carbon" as ThemeId,
  owner: { name: "Dolores", email: "dolores.os@kinflow.app" },
  coaches: [
    { key: "toni", name: "Toni", email: "toni.os@kinflow.app" },
    { key: "neus", name: "Neus", email: "neus.os@kinflow.app" },
  ],
  plans: [
    { key: "prueba", name: "Clase de prueba", price: 0, type: "credits", credits: 1, perWeek: 1, once: true },
    { key: "suelta", name: "Clase suelta", price: 12, type: "credits", credits: 1, perWeek: 1 },
    { key: "2dias", name: "2 días por semana", price: 45, type: "credits", credits: 8, perWeek: 2 },
    { key: "3dias", name: "3 días por semana", price: 55, type: "credits", credits: 12, perWeek: 3 },
    { key: "libre", name: "Libre", price: 65, type: "unlimited", perWeek: 5 },
    { key: "reto", name: "Reto 6 semanas", price: 99, type: "unlimited", perWeek: 4, programs: true },
  ],
  // La primera es la cuenta de demo de alumna: su cuota vence en 2 o 3 días (se ve el cartel al entrar).
  // Algunas ya tienen la cuota vencida y otras vencen esta semana, para ver los recordatorios.
  members: [
    { name: "Sofía Martínez", email: "sofia.os@kinflow.app", plan: "3dias", times: ["18:00", "09:15"], startedDaysAgo: 28, method: "transferencia" },
    { name: "Marga Pons", email: "marga.os@kinflow.app", plan: "reto", times: ["09:15", "10:15"], startedDaysAgo: 12, method: "efectivo" },
    { name: "Laura López", email: "laura.os@kinflow.app", plan: "2dias", times: ["17:00", "18:00"], startedDaysAgo: 34, method: "efectivo" },
    { name: "Catalina Ferrer", email: "catalina.os@kinflow.app", plan: "libre", times: ["09:15", "18:00"], startedDaysAgo: 20, method: "tarjeta" },
    { name: "Carmen Fernández", email: "carmen.os@kinflow.app", plan: "3dias", times: ["10:15", "09:15"], startedDaysAgo: 38, method: "transferencia" },
    { name: "Toni Ramis", email: "toniramis.os@kinflow.app", plan: "libre", times: ["19:00", "18:00"], startedDaysAgo: 9, method: "tarjeta" },
    { name: "Lucía Serra", email: "lucia.os@kinflow.app", plan: "reto", times: ["18:00", "19:00"], startedDaysAgo: 5, method: "transferencia" },
    { name: "Aina Bauzà", email: "aina.os@kinflow.app", plan: "2dias", times: ["09:15", "10:15"], startedDaysAgo: 29, method: "efectivo" },
    { name: "Irene Pons", email: "irene.os@kinflow.app", plan: "3dias", times: ["17:00", "18:00"], startedDaysAgo: 2, method: "transferencia" },
    { name: "Neus Vidal", email: "neusvidal.os@kinflow.app", plan: "libre", times: ["18:00", "19:00"], startedDaysAgo: 41, method: "efectivo" },
    { name: "Marina Castro", email: "marina.os@kinflow.app", plan: "3dias", times: ["09:15", "17:00"], startedDaysAgo: 27, method: "efectivo" },
    { name: "Pilar Rosselló", email: "pilar.os@kinflow.app", plan: "reto", times: ["10:15", "09:15"], startedDaysAgo: 18, method: "tarjeta" },
    { name: "Rocío Mas", email: "rocio.os@kinflow.app", plan: "prueba", times: ["18:00"], startedDaysAgo: 1, method: "efectivo", joinedDaysAgo: 1 },
    { name: "Elena Bosch", email: "elena.os@kinflow.app", plan: "suelta", times: ["09:15"], startedDaysAgo: 3, method: "efectivo", joinedDaysAgo: 3 },
  ],
  firstNames: ["Julia", "Margalida", "Carolina", "Antonia", "Elena", "Paula", "Nuria", "Francisca", "Andrea", "María", "Cristina", "Joana", "Silvia", "Xisca", "Victoria", "Raquel", "Patricia", "Miguel", "Alba", "Eva", "Carla", "Pedro", "Beatriz", "Marta", "Noelia", "Isabel", "Lorena", "Rosa", "Sandra", "Jaume"],
  lastNames: DEMO_ES.lastNames,
  streets: ["C/ Llebeig", "C/ Gregal", "C/ Mestral", "Av. Tucà", "C/ Major", "Passeig Marítim", "C/ Xaloc", "C/ Ponent"],
  city: "Alcúdia",
  classTimes: ["09:15", "09:15", "10:15", "17:00", "18:00", "18:00", "18:00", "19:00"],
  extraMembers: 26,
  planMix: ["2dias", "2dias", "3dias", "3dias", "3dias", "3dias", "libre", "libre", "reto", "reto"],
  posts: [
    { type: "aviso", title: "¡Bienvenidas a la app de Old School!", content: "Desde ahora reservas tus clases, ves el entreno del día y tu cuota desde aquí. Instálala en el móvil: menú del navegador → Añadir a pantalla de inicio. ¡Nos vemos en el gimnasio!", pinned: true, daysAgo: 0 },
    { type: "aviso", title: "Nuevo Reto 6 semanas 💪", content: "Empezamos grupo nuevo el lunes: entrenos sencillos y eficaces, plan de comida y seguimiento personalizado. Plazas limitadas, pregúntanos en el gimnasio o por WhatsApp.", pinned: true, daysAgo: 1 },
    { type: "aviso", title: "Horario de Navidad", content: "Los días 24 y 31 solo hay clase a las 9:15. El 25 y el 1 cerramos. El resto, horario de siempre.", daysAgo: 3 },
    { type: "consejo", title: "Movilidad: 10 minutos para tu espalda", content: "1) 2 min de gato-camello. 2) 2 min de 90/90 de cadera. 3) 2 min de sentadilla profunda con apoyo. 4) 2 min de apertura torácica. 5) 2 min de estiramiento de isquios. Hazlo antes de cada clase.", daysAgo: 5 },
    { type: "receta", title: "Desayuno del reto", content: "Yogur natural, un puñado de frutos rojos, 2 cucharadas de avena y canela. Rápido, saciante y con proteína para empezar el día.", daysAgo: 8 },
  ],
  shop: [
    { name: "Camiseta Old School", description: "Camiseta negra con el logo, tallas S a XL.", price: 20, category: "ropa", stock: 25 },
    { name: "Vendas de boxeo", description: "Par de vendas de 3,5 m.", price: 8, category: "accesorios", stock: 20 },
    { name: "Guantes de boxeo", description: "Guantes de 10 y 12 oz.", price: 35, category: "accesorios", stock: 8 },
    { name: "Proteína whey 1 kg", description: "Sabor chocolate.", price: 35, category: "suplementacion", stock: 10 },
    { name: "Botella 750 ml", description: "Botella de acero inoxidable.", price: 15, category: "accesorios", stock: 8 },
    { name: "Sudadera Old School", description: "Sudadera negra con logo bordado.", price: 40, category: "ropa", stock: 12 },
  ],
  challenges: {
    attendance: { title: "Diciembre sin excusas: 12 clases", description: "Ven 12 veces durante el reto y llévate la insignia.", goal: 12, badge: "🔥" },
  },
  templates: [
    { key: "circuito", name: "Circuito", type: "funcional", durationMinutes: 55, defaultCapacity: 14, color: OS_CIRCUITO, coach: 0 },
    { key: "fuerza", name: "Fuerza", type: "halterofilia", durationMinutes: 55, defaultCapacity: 12, color: "#F97316", coach: 0 },
    { key: "funcional", name: "Funcional", type: "funcional", durationMinutes: 55, defaultCapacity: 14, color: "#A3E635", coach: 1 },
  ],
  // Horario real de Old School (qué clase va en cada hora es orientativo).
  weekday: (d) => {
    if (d === 0 || d === 2)
      return [
        { time: "09:15", tpl: "circuito", coach: 0 },
        { time: "17:00", tpl: "funcional", coach: 1 },
        { time: "18:00", tpl: "circuito", coach: 1 },
      ];
    if (d === 1 || d === 3)
      return [
        { time: "09:15", tpl: "fuerza", coach: 0 },
        { time: "10:15", tpl: "circuito", coach: 0 },
        { time: "18:00", tpl: "fuerza", coach: 1 },
        { time: "19:00", tpl: "circuito", coach: 1 },
      ];
    return [
      { time: "09:15", tpl: "funcional", coach: 0 },
      { time: "10:15", tpl: "circuito", coach: 0 },
      { time: "18:00", tpl: "funcional", coach: 1 },
    ];
  },
  saturday: [],
  wods: [
    {
      title: "Circuito full body",
      blocks: [
        { type: "calentamiento", content: "5 min de bici suave + 2 rondas: 10 sentadillas, 10 puentes de glúteo, 10 círculos de brazos" },
        { type: "metcon", content: "4 vueltas, 40 s de trabajo y 20 s de descanso: sentadilla con kettlebell, remo con mancuerna, zancadas, flexiones (en rodillas si hace falta), plancha, comba" },
        { type: "accesorio", content: "Estiramientos 5 min: isquios, glúteo y espalda" },
      ],
    },
    {
      title: "Fuerza: tren inferior",
      blocks: [
        { type: "calentamiento", content: "3 rondas: 10 sentadillas goblet ligeras + 10 peso muerto rumano con mancuernas + 10 monster walks con banda" },
        { type: "fuerza", content: "Sentadilla goblet 4x8 y peso muerto con kettlebell 4x10. Descanso 90 s. Sube el peso si las últimas 2 repeticiones salen fáciles" },
        { type: "accesorio", content: "3x12 hip thrust + 3x30 s plancha lateral por lado" },
      ],
    },
    {
      title: "Funcional por parejas",
      blocks: [
        { type: "calentamiento", content: "Movilidad articular 5 min + 2 rondas de 10 jumping jacks y 10 mountain climbers" },
        { type: "metcon", content: "AMRAP 20 min por parejas (una trabaja, otra descansa): 10 kettlebell swings, 10 wall balls, 200 m de remo" },
        { type: "accesorio", content: "Core: 3x15 crunch inverso + 3x20 s hollow" },
      ],
    },
    {
      title: "Circuito quema grasa",
      blocks: [
        { type: "calentamiento", content: "Comba 3 min + 2 rondas de 10 sentadillas y 10 flexiones" },
        { type: "metcon", content: "3 vueltas de 6 estaciones, 45 s cada una: burpees, step-up al cajón, swing, remo en máquina, battle rope, plancha con toque de hombro" },
        { type: "accesorio", content: "Vuelta a la calma: 5 min de estiramientos" },
      ],
    },
    {
      title: "Fuerza: tren superior",
      blocks: [
        { type: "calentamiento", content: "3 rondas: 10 dislocaciones con banda + 10 remos con banda + 5 flexiones" },
        { type: "fuerza", content: "Press de hombro con mancuernas 4x8 y remo con mancuerna 4x10 por lado. Descanso 90 s" },
        { type: "accesorio", content: "3x12 curl de bíceps + 3x12 fondos de tríceps en banco" },
      ],
    },
  ],
  program: {
    title: "Reto 6 semanas",
    description: "Tu plan personalizado: 3 entrenos por semana, sube un poco cada semana. Marca cada sesión cuando la hagas.",
    weeks: 6,
    level: "iniciacion",
    sessions: [
      {
        day: 1,
        title: "Piernas y glúteo",
        blocks: (w) => [
          { type: "calentamiento", content: "5 min de bici + 2 rondas de 10 puentes de glúteo y 10 sentadillas" },
          { type: "fuerza", content: `Sentadilla goblet ${w < 3 ? "3x10" : w < 5 ? "4x10" : "4x12"} + hip thrust ${w < 3 ? "3x12" : "4x12"}` },
          { type: "metcon", content: `${w < 4 ? "3" : "4"} vueltas: 12 zancadas, 15 swings, 30 s de comba` },
        ],
      },
      {
        day: 3,
        title: "Tren superior y core",
        blocks: (w) => [
          { type: "calentamiento", content: "2 rondas: 10 dislocaciones con banda, 10 remos con banda, 20 s de plancha" },
          { type: "fuerza", content: `Remo con mancuerna ${w < 3 ? "3x10" : "4x10"} por lado + press de hombro ${w < 3 ? "3x10" : "4x10"}` },
          { type: "accesorio", content: `Core: ${w < 4 ? "3" : "4"} rondas de 30 s de plancha + 15 crunch inverso` },
        ],
      },
      {
        day: 5,
        title: "Circuito quema grasa",
        blocks: (w) => [
          { type: "calentamiento", content: "Comba 3 min + movilidad 5 min" },
          { type: "metcon", content: `${w < 3 ? "3" : w < 5 ? "4" : "5"} vueltas, 40 s trabajo / 20 s descanso: burpees, step-up, swing, remo, mountain climbers` },
          { type: "accesorio", content: "Estiramientos 5 min" },
        ],
      },
    ],
    assignTo: 3,
  },
  notice: { wodTitle: "Circuito full body", className: "Circuito" },
};

/** Perfiles de demo por clave (para las páginas /demo, /demo/ar, /demo/bora y /demo/oldschool). */
export type DemoKey = "es" | "ar" | "bora" | "oldschool";

/** Perfil de la demo que se está armando (España por defecto). */
let P: DemoProfile = DEMO_ES;
/** Sedes creadas para la demo que se está armando. */
let demoLocationIds: string[] = [];

/** Datos de ficha inventados pero coherentes para el socio número i. */
function demoProfile(i: number, named: boolean): UserProfile {
  const phone = P.phone(i, 0);
  if (i === 0) return { phone };
  const year = 1975 + ((i * 7) % 30);
  const month = String(1 + ((i * 5) % 12)).padStart(2, "0");
  const day = String(1 + ((i * 11) % 28)).padStart(2, "0");
  const base: UserProfile = { phone, birthDate: `${year}-${month}-${day}` };
  if (!named) return base;
  return {
    ...base,
    dni: P.idDoc(i),
    address: `${P.streets[i % P.streets.length]} ${3 + ((i * 9) % 60)}, ${P.city}`,
    emergencyName: P.emergency[i % P.emergency.length],
    emergencyPhone: P.phone(i, 1),
  };
}

function createChiaTenant(): SeedResult {
  const tenant = tenantsRepo.create({
    name: P.name,
    slug: slugify(P.name),
    brandColor: P.brandColor,
    themeId: P.themeId,
    ...(P.logo ? { logo: P.logo } : {}),
    status: "active",
    settings: { cancellationWindowHours: 1, enabledModules: DEFAULT_MODULES, currency: P.currency, timezone: P.timezone, placeWord: P.placeWord ?? "gimnasio" },
  });
  const owner = createUserInTenant(tenant.id, { ...P.owner, role: "admin" });
  const coaches = P.coaches.map((c) => createUserInTenant(tenant.id, { name: c.name, email: c.email, role: "coach" }));
  const defs = chiaMemberDefs();
  const members = defs.map((m) => createUserInTenant(tenant.id, { name: m.name, email: m.email, role: "member" }));
  // Fecha de alta realista: la mayoría son socios de hace meses.
  const usersRepo = usersRepoFor(tenant.id);
  const joined = new Map(members.map((u, i) => [u.id, addDays(new Date(), -(defs[i].joinedDaysAgo ?? 60)).toISOString()]));
  usersRepo.replaceAll(usersRepo.list().map((u) => (joined.has(u.id) ? { ...u, createdAt: joined.get(u.id)! } : u)));
  // Ficha de cada socio. Sofía (la cuenta de demo) no tiene fecha de nacimiento
  // para que se vea el aviso "Completa tus datos".
  const profiles = new Map(members.map((u, i) => [u.id, demoProfile(i, defs[i].email.endsWith("@kinflow.app"))]));
  usersRepo.replaceAll(usersRepo.list().map((u) => (profiles.has(u.id) ? { ...u, profile: { ...u.profile, ...profiles.get(u.id)! } } : u)));
  // Sedes (demo de BORA): uno de cada tres socios entrena en la segunda sede.
  const locationIds = (P.locations ?? []).map((l) => locationsRepoFor(tenant.id).create({ tenantId: tenant.id, name: l.name, address: l.address }).id);
  if (locationIds.length > 1) {
    const second = new Set(members.filter((_, i) => i % 3 === 2 && !defs[i].email.endsWith("@kinflow.app")).map((u) => u.id));
    usersRepo.replaceAll(
      usersRepo.list().map((u) => ({ ...u, profile: { ...u.profile, locationId: second.has(u.id) ? locationIds[1] : locationIds[0] } })),
    );
  }
  demoLocationIds = locationIds;

  const exercisesRepo = exercisesRepoFor(tenant.id);
  DEFAULT_EXERCISES.forEach((d) => exercisesRepo.create({ tenantId: tenant.id, isCustom: false, ...d }));

  return { tenant, owner, coaches, members, users: [owner, ...coaches, ...members] };
}

/** Auto-seed: super admin de Kinflow + gimnasio de demo Chia Training. Idempotente. */
export function bootstrapDemoIfNeeded(): void {
  if (get<boolean>(DEMO_CLEARED_KEY, false)) return;
  const seeded = get<boolean>(SEEDED_KEY, false);
  if (demoIsCurrent(seeded)) return;
  if (seeded) removeOldDemo();

  // Ejecuta el trabajo asíncrono (hash de passwords). No bloquea la UI:
  // los datos aparecen tras el primer tick y las páginas usan useDataVersion.
  void seedAsync();
}

/**
 * Para la página /demo: deja el box de ejemplo listo (aunque se hubiera borrado antes)
 * y espera a que termine de crearse, así se puede entrar enseguida.
 */
export async function ensureDemoReady(): Promise<void> {
  if (get<boolean>(DEMO_CLEARED_KEY, false)) remove(DEMO_CLEARED_KEY);
  const seeded = get<boolean>(SEEDED_KEY, false);
  if (demoIsCurrent(seeded)) return;
  if (seeded) removeOldDemo();
  await seedAsync();
}

/** Borra los boxes de la demo anterior sin tocar boxes creados por la persona. */
function removeOldDemo(): void {
  const old = tenantsRepo.list().filter((t) => OLD_DEMO_SLUGS.includes(t.slug));
  if (isBrowser()) {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && old.some((t) => k.startsWith(buildKey(t.id, "")))) keys.push(k);
    }
    keys.forEach((k) => remove(k));
  }
  old.forEach((t) => tenantsRepo.remove(t.id));

  const session = sessionStore.read();
  if (session && old.some((t) => t.id === session.tenantId)) sessionStore.clear();

  const admins = superAdminsStore.list();
  const keptAdmins = admins.filter((a) => !OLD_SUPERADMIN_EMAILS.includes(a.email));
  if (keptAdmins.length !== admins.length) {
    set(buildKey(null, "superadmins"), keptAdmins);
    const superSession = superSessionStore.read();
    if (superSession && !keptAdmins.some((a) => a.id === superSession.superAdminId)) superSessionStore.clear();
  }
}

/** Arma el box de demo de un país (si no existe todavía). */
function seedDemoTenant(profile: DemoProfile, demoHash: string): void {
  if (tenantsRepo.list().some((t) => t.slug === slugify(profile.name))) return;
  P = profile;
  try {
    const chia = createChiaTenant();
    applyPasswordToUsers(chia.tenant.id, demoHash);
    seedClassesFor(chia);
    seedPRsFor(chia);
    seedFeedFor(chia);
    seedWodsFor(chia);
    seedNotificationsFor(chia);
    seedChallengesFor(chia);
    seedProgramsFor(chia);
    seedShopFor(chia);
    seedHealthFor(chia);
    // Invitación de demo pendiente
    createInvitation({
      tenantId: chia.tenant.id,
      invitedBy: chia.owner.id,
      role: "member",
      email: "invitado@ejemplo.com",
    });
  } finally {
    P = DEMO_ES;
  }
}

/** Para las páginas /demo/ar y /demo/bora: arma (si hace falta) ese box de demo. */
export async function ensureDemoProfileReady(key: DemoKey): Promise<void> {
  await ensureDemoReady();
  if (key === "es") return;
  seedDemoTenant(key === "ar" ? DEMO_AR : key === "bora" ? DEMO_BORA : DEMO_OLDSCHOOL, await hashPassword("demo1234"));
  notifyDataChanged();
}

async function seedAsync(): Promise<void> {
  const demoHash = await hashPassword("demo1234");

  // Super admin de la plataforma (la dueña de Kinflow)
  // Navegadores con la demo vieja: el admin de la plataforma ya no lleva un nombre real.
  const oldAdmin = superAdminsStore.list().find((a) => a.email === "admin@kinflow.app" && a.name !== "Equipo Kinflow");
  if (oldAdmin) superAdminsStore.update(oldAdmin.id, { name: "Equipo Kinflow" });
  if (!superAdminsStore.list().some((a) => a.email === "admin@kinflow.app")) {
    superAdminsStore.create({
      name: "Equipo Kinflow",
      email: "admin@kinflow.app",
      passwordHash: demoHash,
    });
  }

  seedDemoTenant(DEMO_ES, demoHash);

  set(SEEDED_KEY, true);
  set(DEMO_VERSION_KEY, DEMO_VERSION);
  set(DEMO_WEEK_KEY, currentWeekKey());
  notifyDataChanged();
}

/** Rellena passwordHash y status para todos los usuarios de un tenant. */
function applyPasswordToUsers(tenantId: string, hash: string): void {
  const repo = usersRepoFor(tenantId);
  const list = repo.list();
  repo.replaceAll(
    list.map((u) => ({
      ...u,
      passwordHash: u.passwordHash ?? hash,
      status: u.status ?? "active",
    })),
  );
}

interface PRSeed {
  name: string;
  values: Array<{ daysAgo: number; value: number; rx?: boolean }>;
}

function seedPRsFor({ tenant, members, coaches }: SeedResult) {
  const exercisesRepo = exercisesRepoFor(tenant.id);
  const prsRepo = personalRecordsRepoFor(tenant.id);
  const allExercises: Exercise[] = exercisesRepo.list();
  const byName = new Map(allExercises.map((e) => [e.name, e]));
  const today = new Date();

  const sets: Array<[User | undefined, PRSeed[]]> = [
    [members[0], [
      { name: "Back Squat", values: [{ daysAgo: 180, value: 60 }, { daysAgo: 120, value: 67.5 }, { daysAgo: 60, value: 72.5 }, { daysAgo: 15, value: 77.5 }] },
      { name: "Deadlift", values: [{ daysAgo: 200, value: 80 }, { daysAgo: 90, value: 92.5 }, { daysAgo: 20, value: 100 }] },
      { name: "Fran", values: [{ daysAgo: 120, value: 9 * 60 + 10 }, { daysAgo: 40, value: 7 * 60 + 25, rx: false }] },
      { name: "Run 5K", values: [{ daysAgo: 150, value: 29 * 60 + 40 }, { daysAgo: 30, value: 26 * 60 + 55 }] },
    ]],
    [members[1], [
      { name: "Back Squat", values: [{ daysAgo: 240, value: 100 }, { daysAgo: 150, value: 115 }, { daysAgo: 60, value: 127.5 }, { daysAgo: 5, value: 135 }] },
      { name: "Clean & Jerk", values: [{ daysAgo: 200, value: 75 }, { daysAgo: 90, value: 87.5 }, { daysAgo: 20, value: 95 }] },
      { name: "Fran", values: [{ daysAgo: 150, value: 5 * 60 + 40 }, { daysAgo: 60, value: 4 * 60 + 50 }, { daysAgo: 20, value: 4 * 60 + 22 }] },
      { name: "Murph", values: [{ daysAgo: 200, value: 56 * 60 }, { daysAgo: 30, value: 49 * 60 + 15 }] },
    ]],
    [members[4], [
      { name: "Snatch", values: [{ daysAgo: 150, value: 32.5 }, { daysAgo: 60, value: 40 }, { daysAgo: 10, value: 42.5 }] },
      { name: "Pull-ups max", values: [{ daysAgo: 90, value: 4 }, { daysAgo: 30, value: 9 }] },
    ]],
    [members[3], [
      { name: "Deadlift", values: [{ daysAgo: 120, value: 140 }, { daysAgo: 25, value: 152.5 }] },
      { name: "Back Squat", values: [{ daysAgo: 100, value: 110 }, { daysAgo: 12, value: 120 }] },
    ]],
    [coaches[0], [
      { name: "Snatch", values: [{ daysAgo: 100, value: 85 }, { daysAgo: 30, value: 90 }] },
      { name: "Back Squat", values: [{ daysAgo: 120, value: 150 }, { daysAgo: 20, value: 160 }] },
    ]],
  ];

  for (const [user, prs] of sets) {
    if (!user) continue;
    for (const s of prs) {
      const ex = byName.get(s.name);
      if (!ex) continue;
      for (const v of s.values) {
        prsRepo.create({
          tenantId: tenant.id,
          userId: user.id,
          exerciseId: ex.id,
          value: v.value,
          rx: v.rx ?? true,
          date: toDateKey(addDays(today, -v.daysAgo)),
        });
      }
    }
  }
}

function seedFeedFor({ tenant, owner }: SeedResult) {
  const postsRepo = postsRepoFor(tenant.id);
  const today = new Date();

  const items = P.posts;

  items.forEach((it) => {
    const post = postsRepo.create({
      tenantId: tenant.id,
      authorId: owner.id,
      type: it.type,
      title: it.title,
      content: it.content,
      pinned: it.pinned ?? false,
    });
    const target = addDays(today, -it.daysAgo);
    postsRepo.replaceAll(postsRepo.list().map((p) => (p.id === post.id ? { ...p, createdAt: target.toISOString() } : p)));
  });
}

function seedClassesFor({ tenant, coaches, members }: SeedResult) {
  const templatesRepo = classTemplatesRepoFor(tenant.id);
  const sessionsRepo = classSessionsRepoFor(tenant.id);
  const bookingsRepo = bookingsRepoFor(tenant.id);
  const checkinsRepo = checkinsRepoFor(tenant.id);
  const plansRepo = membershipPlansRepoFor(tenant.id);
  const membershipsRepo = membershipsRepoFor(tenant.id);
  const paymentsRepo = paymentsRepoFor(tenant.id);
  const [lucas, ana, paula] = coaches;
  const today = new Date();
  const rnd = seededRandom(2026);

  // Planes
  const plans = new Map<string, MembershipPlan>();
  for (const p of P.plans) {
    plans.set(
      p.key,
      plansRepo.create({
        tenantId: tenant.id,
        name: p.name,
        priceMonthly: p.price,
        type: p.type,
        creditsPerMonth: p.credits,
        durationMonths: p.months ?? 1,
        oncePerMember: p.once ?? false,
        includesPrograms: p.programs ?? false,
        active: true,
      }),
    );
  }

  const defs = chiaMemberDefs();

  // Membresías y pagos
  defs.forEach((def, i) => {
    const user = members[i];
    const planDef = P.plans.find((p) => p.key === def.plan);
    const plan = plans.get(def.plan);
    if (!user || !plan || !planDef) return;
    const months = planDef.months ?? 1;
    const start = addDays(today, -def.startedDaysAgo);
    const membership = membershipsRepo.create({
      tenantId: tenant.id,
      userId: user.id,
      planId: plan.id,
      startDate: toDateKey(start),
      endDate: toDateKey(addMonths(start, months)),
      status: "active",
      creditsRemaining: plan.type === "credits" ? ((plan.creditsPerMonth ?? 0) === 0 ? 0 : Math.max(1, Math.round((plan.creditsPerMonth ?? 0) * (1 - def.startedDaysAgo / 30)))) : undefined,
    });
    // Pago del período actual y, en los mensuales, los anteriores desde que se hizo socio (hasta 6)
    const periods = months === 1 ? Math.max(1, Math.min(6, Math.ceil((def.joinedDaysAgo ?? 30) / 30))) : 1;
    for (let k = 0; k < (plan.priceMonthly > 0 ? periods : 0); k++) {
      paymentsRepo.create({
        tenantId: tenant.id,
        userId: user.id,
        membershipId: membership.id,
        amount: plan.priceMonthly,
        method: def.method,
        date: toDateKey(addMonths(start, -k)),
        notes: k === 0 ? (months === 1 ? "Cuota del mes" : `Pago ${planDef.name}`) : "Cuota del mes",
      });
    }
  });

  const weekStart = startOfWeek(today);
  const createSession = (day: Date, time: string, t: ClassTemplate, coach?: User, minutes?: number, loc?: number) =>
    sessionsRepo.create({
      ...(loc && demoLocationIds[loc] ? { locationId: demoLocationIds[loc] } : {}),
      tenantId: tenant.id,
      templateId: t.id,
      date: toDateKey(day),
      startTime: time,
      durationMinutes: minutes ?? t.durationMinutes,
      capacity: t.defaultCapacity,
      coachId: coach?.id ?? t.defaultCoachId,
      status: "scheduled",
    });

  if (P.templates && P.weekday && P.saturday) {
    // Box con plantillas y horario propios (ej. la demo de BORA).
    const byKey = new Map(
      P.templates.map((d) => [
        d.key,
        templatesRepo.create({
          tenantId: tenant.id,
          name: d.name,
          type: d.type,
          durationMinutes: d.durationMinutes,
          defaultCapacity: d.defaultCapacity,
          defaultCoachId: d.coach !== undefined ? coaches[d.coach]?.id : undefined,
          color: d.color,
        }),
      ]),
    );
    for (let w = -3; w <= 2; w++) {
      for (let d = 0; d < 6; d++) {
        const day = addDays(weekStart, w * 7 + d);
        for (const slot of d === 5 ? P.saturday : P.weekday(d)) {
          const t = byKey.get(slot.tpl);
          if (t) createSession(day, slot.time, t, slot.coach !== undefined ? coaches[slot.coach] : undefined, slot.minutes, slot.loc);
        }
      }
    }
  } else {
  // Plantillas de clase
  const tpl = {
    crossfit: templatesRepo.create({ tenantId: tenant.id, name: "CrossFit", type: "wod", durationMinutes: 60, defaultCapacity: 14, defaultCoachId: lucas?.id, color: "#14B8A6" }),
    funcional: templatesRepo.create({ tenantId: tenant.id, name: "Funcional", type: "funcional", durationMinutes: 60, defaultCapacity: 16, defaultCoachId: paula?.id, color: "#A3E635" }),
    gap: templatesRepo.create({ tenantId: tenant.id, name: "GAP", type: "gap", durationMinutes: 45, defaultCapacity: 16, defaultCoachId: ana?.id, color: "#F472B6" }),
    spinning: templatesRepo.create({ tenantId: tenant.id, name: "Spinning", type: "spinning", durationMinutes: 45, defaultCapacity: 14, defaultCoachId: lucas?.id, color: "#38BDF8" }),
    pilates: templatesRepo.create({ tenantId: tenant.id, name: "Pilates", type: "pilates", durationMinutes: 55, defaultCapacity: 10, defaultCoachId: paula?.id, color: "#FBBF24" }),
    openBox: templatesRepo.create({ tenantId: tenant.id, name: "Sala libre", type: "open_box", durationMinutes: 120, defaultCapacity: 20, color: "#94A3B8" }),
  };

  // Horario de gimnasio: lunes a viernes de 6 a 21, sábados de 9 a 13, con clases variadas.
  type Slot = { time: string; t: ClassTemplate; coach?: User; minutes?: number };
  const weekday = (d: number): Slot[] => {
    const monWedFri = d === 0 || d === 2 || d === 4;
    const slots: Slot[] = [
      { time: "06:00", t: tpl.crossfit, coach: lucas },
      { time: "07:00", t: tpl.spinning, coach: lucas },
      { time: "08:00", t: tpl.funcional, coach: paula },
      { time: "09:00", t: monWedFri ? tpl.gap : tpl.pilates, coach: monWedFri ? ana : paula },
      monWedFri ? { time: "10:00", t: tpl.pilates, coach: paula } : { time: "10:00", t: tpl.gap, coach: ana },
      { time: "12:00", t: tpl.openBox },
      { time: "17:00", t: tpl.funcional, coach: paula },
      { time: "18:00", t: tpl.crossfit, coach: lucas },
      { time: "19:00", t: monWedFri ? tpl.spinning : tpl.gap, coach: monWedFri ? lucas : ana },
    ];
    if (d === 0 || d === 2) slots.push({ time: "20:00", t: tpl.crossfit, coach: ana });
    else if (d === 1 || d === 3) slots.push({ time: "20:00", t: tpl.pilates, coach: paula });
    else slots.push({ time: "20:00", t: tpl.openBox, minutes: 60 });
    return slots;
  };
  const saturday: Slot[] = [
    { time: "09:00", t: tpl.funcional, coach: paula },
    { time: "10:00", t: tpl.spinning, coach: lucas },
    { time: "11:00", t: tpl.openBox },
  ];

  for (let w = -3; w <= 2; w++) {
    for (let d = 0; d < 6; d++) {
      const day = addDays(weekStart, w * 7 + d);
      for (const slot of d === 5 ? saturday : weekday(d)) createSession(day, slot.time, slot.t, slot.coach, slot.minutes);
    }
  }
  }

  // Reservas: cada socio va según su plan, en sus horarios preferidos.
  const sessions = sessionsRepo.list();
  const booked = new Map<string, number>();
  const from = addDays(today, -21);
  const until = addDays(today, 6);
  defs.forEach((def, i) => {
    const user = members[i];
    const perWeek = P.plans.find((p) => p.key === def.plan)?.perWeek ?? 2;
    if (!user) return;
    const byWeek = new Map<string, number>();
    // Misma regla que la app: una sola reserva por actividad y por día
    const activityDays = new Set<string>();
    // Orden mezclado para repartir las reservas en toda la semana, no solo al principio
    const order = sessions.map((s) => ({ s, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.s);
    for (const s of order) {
      const when = new Date(s.date + "T" + s.startTime + ":00");
      if (when < from || when > until) continue;
      if (!def.times.includes(s.startTime)) continue;
      const wk = toDateKey(startOfWeek(when));
      if ((byWeek.get(wk) ?? 0) >= perWeek) continue;
      if (activityDays.has(`${s.date}|${s.templateId}`)) continue;
      if (rnd() < 0.35) continue;
      const count = booked.get(s.id) ?? 0;
      if (count >= s.capacity) continue;
      const bk = bookingsRepo.create({ tenantId: tenant.id, sessionId: s.id, userId: user.id, status: "confirmed" });
      booked.set(s.id, count + 1);
      byWeek.set(wk, (byWeek.get(wk) ?? 0) + 1);
      activityDays.add(`${s.date}|${s.templateId}`);
      if (when < today) {
        checkinsRepo.create({ tenantId: tenant.id, bookingId: bk.id, sessionId: s.id, userId: user.id, checkedInAt: when.toISOString() });
      }
    }
  });
}

// ---- WODs ----

interface WodSeedDef {
  title: string;
  blocks: WodBlock[];
}

const WOD_LIBRARY: WodSeedDef[] = [
  {
    title: "Fran",
    blocks: [
      { type: "calentamiento", content: "3 rondas: 200m row + 10 air squats + 10 pass-throughs con PVC + 10 scap pull-ups" },
      { type: "fuerza", content: "Thruster técnico 5x3 subiendo hasta encontrar peso cómodo" },
      { type: "metcon", content: "For time: 21-15-9 de Thrusters (43/30 kg) y Pull-ups. Cap: 10 min." },
    ],
  },
  {
    title: "5x5 Back Squat + AMRAP",
    blocks: [
      { type: "calentamiento", content: "500m bike easy + 2 rondas de: 10 goblet squats + 10 band pull-aparts" },
      { type: "fuerza", content: "5x5 Back Squat @ 75-80% 1RM. Descanso 2-3 min." },
      { type: "metcon", content: "AMRAP 12': 10 wall-balls + 10 KBS 24/16 + 200m run" },
    ],
  },
  {
    title: "Cindy",
    blocks: [
      { type: "calentamiento", content: "400m run + 3 rondas de 5 pull-ups + 10 push-ups + 15 air squats a ritmo suave" },
      { type: "metcon", content: "AMRAP 20': 5 pull-ups + 10 push-ups + 15 air squats. Anota rondas completas." },
      { type: "accesorio", content: "Opcional: 3x8 hollow rocks + 3x30s plancha lateral por lado" },
    ],
  },
  {
    title: "DT",
    blocks: [
      { type: "calentamiento", content: "3 rondas: 250m row + 10 barbell RDL + 5 clean high pull técnicos" },
      { type: "fuerza", content: "Complex técnico: 3 deadlift + 2 hang power clean + 1 push jerk. 4 sets sin fallo." },
      { type: "metcon", content: "5 rondas for time: 12 deadlift + 9 hang power clean + 6 push jerk (60/42 kg)" },
    ],
  },
  {
    title: "Snatch + Row",
    blocks: [
      { type: "calentamiento", content: "3 rondas: 200m row + 10 OHS con PVC + 5 snatch pulls" },
      { type: "fuerza", content: "EMOM 10': 2 power snatch subiendo peso cada 2 min" },
      { type: "metcon", content: "3 rondas for time: 500m row + 15 OHS 40/30 kg + 10 T2B" },
    ],
  },
  {
    title: "Helen",
    blocks: [
      { type: "calentamiento", content: "400m jog + 2 rondas de 10 KBS ligeros + 5 pull-ups estrictos" },
      { type: "metcon", content: "3 rondas for time: 400m run + 21 KBS 24/16 + 12 pull-ups" },
      { type: "accesorio", content: "3x10 GHD sit-ups o V-ups si no hay GHD" },
    ],
  },
  {
    title: "Deadlift heavy",
    blocks: [
      { type: "calentamiento", content: "3 rondas: 10 glute bridges + 10 good mornings + 5 deadlift ligeros" },
      { type: "fuerza", content: "Deadlift: 5-5-3-3-1-1-1 subiendo hasta 90% 1RM" },
      { type: "metcon", content: "3 rondas: 10 deadlift 100/70 + 15 box jumps 60/50 + 200m run" },
    ],
  },
  {
    title: "Grace",
    blocks: [
      { type: "calentamiento", content: "500m row + 2 rondas: 10 push press vacío + 10 front squats vacío" },
      { type: "metcon", content: "For time: 30 clean & jerk 60/42 kg. Cap: 8 min." },
    ],
  },
  {
    title: "Push day",
    blocks: [
      { type: "calentamiento", content: "3 rondas: 10 band pull-aparts + 10 push-ups + 10 dislocaciones" },
      { type: "fuerza", content: "Strict press: 5x5 progresivos + 3x8 push-ups strict" },
      { type: "metcon", content: "AMRAP 10': 10 dumbbell push press 22.5/15 + 10 burpees over dumbbell" },
    ],
  },
  {
    title: "Filthy Fifty (scaled)",
    blocks: [
      { type: "calentamiento", content: "5 min movilidad libre + 400m jog" },
      { type: "metcon", content: "For time: 50 box jumps 24/20 + 50 jumping pull-ups + 50 KB swings 16/12 + 50 walking lunges + 50 K2E + 50 push press 20/15 + 50 back extensions + 50 wall balls + 50 burpees + 50 double unders" },
    ],
  },
  {
    title: "Nancy",
    blocks: [
      { type: "calentamiento", content: "400m jog + 2 rondas: 10 OHS con PVC + 5 snatch balance ligero" },
      { type: "metcon", content: "5 rondas for time: 400m run + 15 OHS 43/30" },
    ],
  },
  {
    title: "Hero WOD — Murph (partido)",
    blocks: [
      { type: "calentamiento", content: "5 min bike + movilidad de hombro y cadera" },
      { type: "metcon", content: "For time: 1600m run + 100 pull-ups + 200 push-ups + 300 air squats + 1600m run. Partido en rondas de 5-10-15." },
      { type: "accesorio", content: "10 min de foam roller y estiramiento" },
    ],
  },
  {
    title: "Karen",
    blocks: [
      { type: "calentamiento", content: "3 rondas: 10 air squats + 10 wall-balls ligeros + 10 glute bridges" },
      { type: "metcon", content: "For time: 150 wall-balls 9/6 kg. Cap: 15 min." },
    ],
  },
  {
    title: "EMOM técnico",
    blocks: [
      { type: "calentamiento", content: "400m row + 3 rondas de 10 kip swings + 5 muscle-ups progresivos" },
      { type: "fuerza", content: "EMOM 12': min1 5 pull-ups estrictos, min2 8 HSPU, min3 10 pistols" },
      { type: "metcon", content: "AMRAP 8': 5 HSPU + 10 T2B + 15 air squats" },
    ],
  },
];

function seedWodsFor({ tenant, users }: SeedResult) {
  const admin = users.find((u) => u.role === "admin") ?? users[0];
  if (!admin) return;
  const today = new Date();
  // 14 días: ayer y 13 días hacia adelante (para que "hoy" tenga WOD)
  for (let i = -1; i < 13; i++) {
    const d = addDays(today, i);
    const lib = P.wods ?? WOD_LIBRARY;
    const def = lib[(i + 1) % lib.length];
    seedWod(tenant.id, admin.id, {
      date: toDateKey(d),
      title: def.title,
      blocks: def.blocks,
      publish: true,
    });
  }
}

function seedNotificationsFor({ tenant, members }: SeedResult) {
  const repo = notificationsRepoFor(tenant.id);
  const [ana, diego] = members;
  const now = Date.now();
  const wodWord = (P.placeWord ?? "gimnasio") === "box" ? "WOD" : "Entreno";
  const mk = (
    userId: string,
    type: import("@/types").NotificationType,
    title: string,
    body: string,
    linkTo: string,
    minutesAgo: number,
    read = false,
  ) => {
    const n = repo.create({ tenantId: tenant.id, userId, type, title, body, linkTo, read });
    const iso = new Date(now - minutesAgo * 60_000).toISOString();
    repo.replaceAll(repo.list().map((x) => (x.id === n.id ? { ...x, createdAt: iso } : x)));
  };
  if (ana) {
    mk(ana.id, "new_post", `Nuevo ${wodWord === "WOD" ? "WOD" : "entreno"} publicado`, `${P.notice?.wodTitle ?? "Fran"} · ${wodWord === "WOD" ? "WOD del día" : "Entreno del día"}`, "/feed", 45);
    // Perfiles con aviso propio: el recordatorio de cuota lo genera la app (scanExpiringMembershipsForTenant).
    if (!P.notice) mk(ana.id, "membership_expiring", "Tu plan vence pronto", "Tu plan de 12 clases vence en 6 días.", "/dashboard", 60 * 6);
    mk(ana.id, "waitlist_promoted", "¡Saliste de la lista de espera!", `${P.notice?.className ?? "CrossFit"} · mañana a las 19:00`, "/reservas", 60 * 26, true);
  }
  if (diego) {
    mk(diego.id, "new_post", `Nuevo ${wodWord === "WOD" ? "WOD" : "entreno"} publicado`, `${P.notice?.wodTitle ?? "Fran"} · ${wodWord === "WOD" ? "WOD del día" : "Entreno del día"}`, "/feed", 30);
    mk(diego.id, "session_cancelled", "Clase cancelada", `Se canceló el ${P.notice?.className ?? "CrossFit"} del jueves a las ${P.notice ? "18:00" : "07:00"}.`, "/reservas", 60 * 12);
  }
}

// ---- Seeds Fase 11 ----

import { challengesRepoFor, challengeParticipantsRepoFor } from "./storage/repositories/challenges.repo";
import {
  programsRepoFor,
  programSessionsRepoFor,
  programAssignmentsRepoFor,
  programProgressRepoFor,
} from "./storage/repositories/programs.repo";
import { productsRepoFor } from "./storage/repositories/products.repo";
import { ordersRepoFor } from "./storage/repositories/orders.repo";
import { bodyMetricsRepoFor } from "./storage/repositories/bodyMetrics.repo";

function seedChallengesFor({ tenant, members }: SeedResult) {
  const chRepo = challengesRepoFor(tenant.id);
  const partsRepo = challengeParticipantsRepoFor(tenant.id);
  const exRepo = exercisesRepoFor(tenant.id);
  const [ana, diego] = members;
  const today = new Date();
  const start = toDateKey(addDays(today, -10));
  const end = toDateKey(addDays(today, 20));

  const c1 = chRepo.create({
    tenantId: tenant.id,
    title: P.challenges.attendance.title,
    description: P.challenges.attendance.description,
    type: "attendance",
    goal: P.challenges.attendance.goal ?? 12,
    startDate: start,
    endDate: end,
    status: "active",
    badge: P.challenges.attendance.badge ?? "🏋️",
  });
  const fran = P.challenges.fran ? exRepo.list().find((e) => e.name === "Fran") : undefined;
  if (fran && P.challenges.fran) {
    const c2 = chRepo.create({
      tenantId: tenant.id,
      title: P.challenges.fran.title,
      description: P.challenges.fran.description,
      type: "benchmark",
      goal: fran.id,
      startDate: start,
      endDate: end,
      status: "active",
      badge: "🔥",
    });
    if (ana) partsRepo.create({ tenantId: tenant.id, challengeId: c2.id, userId: ana.id, progress: 0 });
    if (diego) partsRepo.create({ tenantId: tenant.id, challengeId: c2.id, userId: diego.id, progress: 0 });
  }
  if (ana) partsRepo.create({ tenantId: tenant.id, challengeId: c1.id, userId: ana.id, progress: 4 });
  if (diego) partsRepo.create({ tenantId: tenant.id, challengeId: c1.id, userId: diego.id, progress: 9 });
}

function seedProgramsFor({ tenant, users }: SeedResult) {
  const owner = users.find((u) => u.role === "admin") ?? users[0];
  if (!owner) return;
  if (P.program) {
    seedCustomProgram(tenant.id, owner.id, users, P.program);
    return;
  }
  const prog = programsRepoFor(tenant.id).create({
    tenantId: tenant.id,
    title: "Fuerza básica 4 semanas",
    description: "Programa progresivo de fuerza con 3 sesiones semanales.",
    weeks: 4,
    level: "iniciacion",
    createdBy: owner.id,
  });
  const sessionsRepo = programSessionsRepoFor(tenant.id);
  for (let w = 1; w <= 4; w++) {
    sessionsRepo.create({
      tenantId: tenant.id, programId: prog.id, weekNumber: w, dayNumber: 1,
      title: "Squat day",
      blocks: [
        { type: "calentamiento", content: "3 rondas: 10 goblet + 10 band pull-apart" },
        { type: "fuerza", content: `Back Squat 5x5 progresivo (semana ${w})` },
      ],
    });
    sessionsRepo.create({
      tenantId: tenant.id, programId: prog.id, weekNumber: w, dayNumber: 3,
      title: "Press day",
      blocks: [
        { type: "calentamiento", content: "3 rondas: 10 push-ups + 10 dislocaciones" },
        { type: "fuerza", content: `Strict Press 5x5 (semana ${w})` },
      ],
    });
    sessionsRepo.create({
      tenantId: tenant.id, programId: prog.id, weekNumber: w, dayNumber: 5,
      title: "Deadlift day",
      blocks: [
        { type: "calentamiento", content: "3 rondas: 10 good mornings + 10 glute bridges" },
        { type: "fuerza", content: `Deadlift 5-5-3-3-1 (semana ${w})` },
      ],
    });
  }
  // La rutina de ejemplo va a un socio cuyo plan incluye entreno personalizado.
  const withPrograms = new Set(
    membershipPlansRepoFor(tenant.id).list().filter((p) => p.includesPrograms).map((p) => p.id),
  );
  const eligible = new Set(
    membershipsRepoFor(tenant.id).list().filter((m) => m.status === "active" && withPrograms.has(m.planId)).map((m) => m.userId),
  );
  const ana = users.find((u) => u.role === "member" && eligible.has(u.id)) ?? users.find((u) => u.role === "member");
  if (ana) {
    const assignment = programAssignmentsRepoFor(tenant.id).create({
      tenantId: tenant.id, programId: prog.id, userId: ana.id, assignedBy: owner.id,
      startDate: toDateKey(addDays(new Date(), -14)), status: "active",
    });
    const first3 = sessionsRepoFor_seed_helper(tenant.id, prog.id).slice(0, 3);
    for (const s of first3) {
      programProgressRepoFor(tenant.id).create({
        tenantId: tenant.id, assignmentId: assignment.id, programSessionId: s.id,
        completedAt: new Date().toISOString(),
      });
    }
  }
}

/** Rutina propia del perfil (ej. el Reto 6 semanas de Old School), asignada a las primeras socias cuyo plan la incluye. */
function seedCustomProgram(tenantId: string, ownerId: string, users: User[], def: NonNullable<DemoProfile["program"]>) {
  const prog = programsRepoFor(tenantId).create({
    tenantId,
    title: def.title,
    description: def.description,
    weeks: def.weeks,
    level: def.level,
    createdBy: ownerId,
  });
  const sessionsRepo = programSessionsRepoFor(tenantId);
  for (let w = 1; w <= def.weeks; w++) {
    for (const s of def.sessions) {
      sessionsRepo.create({ tenantId, programId: prog.id, weekNumber: w, dayNumber: s.day, title: s.title, blocks: s.blocks(w) });
    }
  }
  const withPrograms = new Set(membershipPlansRepoFor(tenantId).list().filter((p) => p.includesPrograms).map((p) => p.id));
  const eligible = new Set(
    membershipsRepoFor(tenantId).list().filter((m) => m.status === "active" && withPrograms.has(m.planId)).map((m) => m.userId),
  );
  const members = users.filter((u) => u.role === "member" && eligible.has(u.id)).slice(0, def.assignTo);
  const ordered = sessionsRepoFor_seed_helper(tenantId, prog.id);
  members.forEach((m, i) => {
    const assignment = programAssignmentsRepoFor(tenantId).create({
      tenantId, programId: prog.id, userId: m.id, assignedBy: ownerId,
      startDate: toDateKey(addDays(new Date(), -(14 - i * 4))), status: "active",
    });
    for (const s of ordered.slice(0, Math.max(1, 6 - i * 2))) {
      programProgressRepoFor(tenantId).create({
        tenantId, assignmentId: assignment.id, programSessionId: s.id, completedAt: new Date().toISOString(),
      });
    }
  });
}

function sessionsRepoFor_seed_helper(tenantId: string, programId: string) {
  return programSessionsRepoFor(tenantId)
    .query({ programId })
    .sort((a, b) => a.weekNumber - b.weekNumber || a.dayNumber - b.dayNumber);
}

function seedShopFor({ tenant, members }: SeedResult) {
  const pRepo = productsRepoFor(tenant.id);
  const items = P.shop;
  const created = items.map((it) => pRepo.create({ tenantId: tenant.id, ...it, imageUrl: undefined, active: true }));
  const [ana, diego] = members;
  const oRepo = ordersRepoFor(tenant.id);
  if (ana) {
    const p = created[0];
    oRepo.create({
      tenantId: tenant.id, userId: ana.id,
      items: [{ productId: p.id, qty: 1, priceAtOrder: p.price, name: p.name }],
      total: p.price, status: "pendiente",
    });
  }
  if (diego) {
    const p1 = created[3], p2 = created[1];
    oRepo.create({
      tenantId: tenant.id, userId: diego.id,
      items: [
        { productId: p1.id, qty: 1, priceAtOrder: p1.price, name: p1.name },
        { productId: p2.id, qty: 1, priceAtOrder: p2.price, name: p2.name },
      ],
      total: p1.price + p2.price, status: "listo",
    });
  }
}

function seedHealthFor({ tenant, members }: SeedResult) {
  const ana = members[0];
  if (!ana) return;
  const bm = bodyMetricsRepoFor(tenant.id);
  const today = new Date();
  const points = [
    { d: 240, w: 66.5, f: 27, hr: 68 },
    { d: 200, w: 66.2, f: 26.5, hr: 67 },
    { d: 160, w: 65.8, f: 26, hr: 66 },
    { d: 120, w: 65.4, f: 25.5, hr: 65 },
    { d: 90, w: 65.0, f: 24.8, hr: 64 },
    { d: 60, w: 64.7, f: 24.2, hr: 63 },
    { d: 30, w: 64.4, f: 23.8, hr: 62 },
    { d: 10, w: 64.1, f: 23.5, hr: 61 },
    { d: 2, w: 64.0, f: 23.3, hr: 60 },
  ];
  for (const p of points) {
    bm.create({
      tenantId: tenant.id, userId: ana.id,
      date: toDateKey(addDays(today, -p.d)),
      weightKg: p.w, bodyFatPct: p.f, restingHr: p.hr,
    });
  }
}
