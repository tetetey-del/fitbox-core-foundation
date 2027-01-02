export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
}

/** Rol dentro de un tenant. El super_admin es GLOBAL y no vive aquí. */
export type UserRole = "admin" | "coach" | "member";

export const USER_ROLE_LABEL: Record<UserRole, string> = {
  admin: "Admin",
  coach: "Coach",
  member: "Socio",
};

export type ThemeId =
  | "dark-carbon"
  | "light-clean"
  | "neon"
  | "warm-earth"
  | "corporate-blue"
  | "chia"
  | "flow"
  | "flow-amarillo";

export interface TenantModules {
  reservas: boolean;
  socios: boolean;
  prs: boolean;
  feed: boolean;
  pagos: boolean;
  challenges: boolean;
  programs: boolean;
  shop: boolean;
  health: boolean;
}

export const DEFAULT_MODULES: TenantModules = {
  reservas: true,
  socios: true,
  prs: true,
  feed: true,
  pagos: true,
  challenges: true,
  programs: true,
  shop: true,
  health: true,
};

export type CurrencyCode = "EUR" | "ARS" | "USD";

export const CURRENCY_LABEL: Record<CurrencyCode, string> = {
  EUR: "Euro (€)",
  ARS: "Peso argentino ($)",
  USD: "Dólar (US$)",
};

export interface TenantSettings {
  cancellationWindowHours: number;
  /** Cómo se organizan las clases: con reservas (por defecto) o con turnos fijos. */
  attendanceMode?: "bookings" | "fixed";
  /** Cómo se llama el lugar en la app: gimnasio (por defecto), box, centro o estudio. */
  placeWord?: "gimnasio" | "box" | "centro" | "estudio";
  /**
   * Con cuántos días de calendario de antelación pueden reservar los socios (contando hoy).
   * 3 = hoy, mañana y pasado. 0 o vacío = sin límite.
   */
  bookingWindowDays?: number;
  /**
   * Cómo se abren las reservas: "rolling" = hasta X días antes (bookingWindowDays);
   * "weekly" = la semana siguiente se abre entera un día fijo (bookingOpenWeekday) desde las 00:00.
   */
  bookingMode?: "rolling" | "weekly";
  /** Reservas por semana: qué día se abre la semana siguiente (0 = lunes … 6 = domingo). */
  bookingOpenWeekday?: number;
  /**
   * Cuando se libera un lugar en una clase con lista de espera:
   * "auto" (por defecto) = se apunta sola la primera de la lista y le llega el aviso;
   * "offer" = se le ofrece y tiene waitlistOfferMinutes minutos (15, 30 o 60) para confirmarlo.
   */
  waitlistMode?: "auto" | "offer";
  /** Minutos para confirmar un lugar ofrecido (modo "offer"): 15, 30 o 60. Por defecto, 15. */
  waitlistOfferMinutes?: number;
  /**
   * Si un socio cancela con menos de cancellationWindowHours horas:
   * "charge" (por defecto) = puede cancelar, pero se le descuenta la clase (el lugar pasa a la lista de espera);
   * "block" = ya no puede cancelar: tiene que avisar al gimnasio, que lo quita desde la clase.
   */
  lateCancelPolicy?: "charge" | "block";
  /** Si los socios pueden reservar más de una clase de la misma actividad el mismo día. Por defecto, no. */
  multipleBookingsPerDay?: boolean;
  enabledModules?: TenantModules;
  /** Moneda en la que el box cobra. Por defecto, euros. */
  currency?: CurrencyCode;
  /** Zona horaria del box (para saber cuándo empieza cada clase). Por defecto, la del navegador del dueño. */
  timezone?: string;
  /** Si los socios ven el WOD del día. Por defecto, visible. */
  wodVisibility?: WodVisibility;
}

/**
 * Visibilidad del WOD para los socios:
 * - visible: lo ven desde que se publica.
 * - after_day: lo ven recién al día siguiente (para registrar marcas sin saber antes qué toca).
 * - staff_only: solo lo ven el admin y los coaches.
 */
export type WodVisibility = "visible" | "after_day" | "staff_only";

export const WOD_VISIBILITY_LABEL: Record<WodVisibility, string> = {
  visible: "Visible para los socios desde que se publica",
  after_day: "Los socios lo ven recién al día siguiente",
  staff_only: "Solo lo ven el admin y los coaches",
};

export type TenantStatus = "active" | "suspended";

/** Plan de Kinflow del box. Lo decide la plataforma, no el dueño. */
export type PlanId = "starter" | "pro" | "business";
export type SubscriptionStatus = "trial" | "active" | "blocked";

export interface TenantSubscription {
  plan: PlanId;
  status: SubscriptionStatus;
  /** Fin de la prueba gratis (ISO). */
  trialEndsAt?: string | null;
  /** Cómo paga Kinflow: por mes o por año. */
  billingPeriod?: BillingPeriod;
  /** Próxima renovación (YYYY-MM-DD). */
  nextChargeOn?: string | null;
}

export type BillingPeriod = "monthly" | "annual";

export interface Tenant extends BaseEntity {
  name: string;
  slug: string;
  logo?: string;
  brandColor: string;
  themeId?: ThemeId;
  status?: TenantStatus;
  settings?: TenantSettings;
  /** Cuándo aceptó el gimnasio los términos y qué versión (prueba de la aceptación). */
  termsAcceptedAt?: string;
  termsVersion?: string;
  /** Íconos de la app instalada generados desde el logo (URLs "180", "192", "512"). Solo boxes reales. */
  appIcon?: Record<string, string>;
  /** Ajustes del ícono elegidos por el box: tamaño del logo y color de fondo. */
  appIconStyle?: { scale?: number; bg?: string };
  /** Plan del box (solo lectura: viene de Supabase, tabla tenant_plans). */
  subscription?: TenantSubscription;
}

export type UserStatus = "active" | "invited" | "pending" | "suspended";

export type MemberGoal = "fuerza" | "perder_peso" | "resistencia" | "general";

export const MEMBER_GOAL_LABEL: Record<MemberGoal, string> = {
  fuerza: "Ganar fuerza",
  perder_peso: "Perder peso",
  resistencia: "Mejorar resistencia",
  general: "Salud general",
};

export interface UserProfile {
  goal?: MemberGoal;
  bio?: string;
  /** Si el socio permite al staff ver sus métricas de salud. Default false. */
  showHealthToCoach?: boolean;
  /** Datos de contacto y ficha del socio. */
  phone?: string;
  /** YYYY-MM-DD. Obligatoria para socios: si falta, la app les pide completarla. */
  birthDate?: string;
  dni?: string;
  address?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  /** Sede principal del socio (puede reservar en cualquiera). */
  locationId?: string;
}

export interface User extends BaseEntity {
  tenantId: string;
  name: string;
  email: string;
  role: UserRole;
  avatar?: string;
  passwordHash?: string;
  status?: UserStatus;
  profile?: UserProfile;
}

export type InvitationStatus = "pending" | "accepted" | "revoked" | "expired";

export interface Invitation extends BaseEntity {
  tenantId: string;
  code: string;
  email?: string;
  /** Móvil de la persona invitada, para mandarle la invitación por WhatsApp. */
  phone?: string;
  /** Ficha del socio creada junto con la invitación (al aceptar, se usa esa ficha). */
  memberId?: string;
  /** false = no mandar la invitación por email aunque tenga email. */
  sendEmail?: boolean;
  role: "coach" | "member";
  planId?: string;
  invitedBy: string;
  status: InvitationStatus;
  expiresAt: string;
  acceptedByUserId?: string;
}

export interface PasswordResetCode extends BaseEntity {
  userId: string;
  code: string;
  expiresAt: string;
  used: boolean;
}

/** Super admin GLOBAL del SaaS. No pertenece a ningún tenant. */
export interface SuperAdmin {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  passwordHash?: string;
}

export interface Member extends BaseEntity {
  tenantId: string;
  userId: string;
  membershipType?: string;
  active: boolean;
  joinedAt: string;
}

export interface Session {
  tenantId: string;
  userId: string;
  role: UserRole;
  /** Presente si un super admin está impersonando este tenant. */
  impersonatedBy?: string; // superAdminId
  /** true si el box vive en Supabase (box real); ausente en la demo, que vive en el navegador. */
  cloud?: boolean;
}

/** Sesión activa del super admin (guardada global, aparte). */
export interface SuperSession {
  superAdminId: string;
}

// ---- Clases y reservas ----

export type ClassType =
  | "wod"
  | "funcional"
  | "halterofilia"
  | "gimnasticos"
  | "movilidad"
  | "open_box"
  | "personal"
  | "gap"
  | "spinning"
  | "pilates"
  | "otro";

export interface ClassTemplate extends BaseEntity {
  tenantId: string;
  name: string;
  type: ClassType;
  durationMinutes: number;
  defaultCapacity: number;
  defaultCoachId?: string;
  color?: string;
}

export type ClassSessionStatus = "scheduled" | "cancelled";

export interface ClassSession extends BaseEntity {
  tenantId: string;
  templateId: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  capacity: number;
  coachId?: string;
  status: ClassSessionStatus;
  /** Sede donde se da la clase. Vacío = la sede principal. */
  locationId?: string;
  /** Clase especial agregada a mano en un día cerrado (festivo): se puede reservar. */
  special?: boolean;
}

/** Día cerrado (festivo, vacaciones…): no hay clases y no se generan. */
export interface ClosedDay extends BaseEntity {
  tenantId: string;
  /** "YYYY-MM-DD" */
  date: string;
  reason?: string;
}

/** Sede del box (Pro: hasta 2; Business: sin límite). */
export interface Location extends BaseEntity {
  tenantId: string;
  name: string;
  address?: string;
}

/**
 * offered = se liberó un lugar y se le ofreció a esta persona de la lista de espera;
 * tiene hasta offerExpiresAt para confirmarlo (si no, pasa a la siguiente).
 */
export type BookingStatus = "confirmed" | "waitlist" | "offered" | "cancelled";

export interface Booking extends BaseEntity {
  tenantId: string;
  sessionId: string;
  userId: string;
  status: BookingStatus;
  position?: number;
  /** Hasta cuándo puede confirmar el lugar ofrecido (ISO). */
  offerExpiresAt?: string;
  /** true si se le venció el plazo para confirmar. */
  offerExpired?: boolean;
  /** Apuntada sola desde la lista de espera. */
  autoPromoted?: boolean;
  /**
   * La lista de espera le dio el lugar cuando ya faltaban menos horas que el plazo de cancelación:
   * puede cancelar siempre y sin que se le descuente (nunca tuvo tiempo de cancelar a tiempo).
   */
  autoPromotedLate?: boolean;
  /** Lugar de un turno fijo (no es una reserva guardada). */
  fixed?: boolean;
}

export interface CheckIn extends BaseEntity {
  tenantId: string;
  bookingId: string;
  sessionId: string;
  userId: string;
  checkedInAt: string;
}

export const CLASS_TYPE_LABEL: Record<ClassType, string> = {
  wod: "CrossFit",
  funcional: "Funcional",
  halterofilia: "Halterofilia",
  gimnasticos: "Gimnásticos",
  movilidad: "Movilidad",
  open_box: "Open Box",
  personal: "Entrenamiento personal",
  gap: "GAP",
  spinning: "Spinning",
  pilates: "Pilates",
  otro: "Otro",
};

// ---- Membresías y pagos ----

export type PlanType = "unlimited" | "credits";

export interface MembershipPlan extends BaseEntity {
  tenantId: string;
  name: string;
  /** Precio que se cobra por cada período del plan (un mes, salvo que durationMonths diga otra cosa). */
  priceMonthly: number;
  type: PlanType;
  creditsPerMonth?: number;
  /** Duración del plan en meses: 1 mensual, 3 trimestral, 6 semestral, 12 anual. Por defecto 1. */
  durationMonths?: number;
  /** Unidad de la duración. Vacío o "months" = se usa durationMonths. */
  durationUnit?: PlanDurationUnit;
  /** Cantidad de días o semanas cuando durationUnit es "days" o "weeks". */
  durationCount?: number;
  /** Si es true, cada persona puede tenerlo una sola vez (por ejemplo, la clase de prueba). */
  oncePerMember?: boolean;
  /** Si es true, el plan incluye entreno personalizado: el socio ve Rutinas y se le pueden asignar. */
  includesPrograms?: boolean;
  /** Turnos fijos: cuántos días por semana tiene el socio (vacío = sin límite). */
  timesPerWeek?: number;
  /**
   * Reservas: cuántas clases por semana (lunes a domingo) puede reservar el socio por su cuenta.
   * Vacío o 0 = sin límite. El dueño y los coaches pueden apuntarlo igual, aunque pase el límite.
   */
  maxBookingsPerWeek?: number;
  active: boolean;
}

export type PlanDurationUnit = "days" | "weeks" | "months";

export const PLAN_DURATION_LABEL: Record<number, string> = {
  1: "Mensual",
  3: "Trimestral",
  6: "Semestral",
  12: "Anual",
};

/** "pending" = asignado pero sin pagar: no corre hasta que se registra el pago. */
export type MembershipStatus = "active" | "expired" | "cancelled" | "pending";

export interface Membership extends BaseEntity {
  tenantId: string;
  userId: string;
  planId: string;
  startDate: string;
  endDate: string;
  status: MembershipStatus;
  creditsRemaining?: number;
  /** Turnos fijos del socio (gimnasios que trabajan sin reservas). */
  fixedSlots?: FixedSlot[];
}

/** Un turno fijo semanal: tal clase, tal día de la semana, a tal hora. */
export interface FixedSlot {
  templateId: string;
  /** 0 = lunes … 6 = domingo */
  weekday: number;
  startTime: string;
  locationId?: string;
}

export type MembershipUiStatus =
  | "active"
  | "expiring_soon"
  | "expired"
  | "pending"
  | "none";

export type PaymentMethod = "efectivo" | "tarjeta" | "transferencia" | "domiciliacion" | "otro";

export interface Payment extends BaseEntity {
  tenantId: string;
  userId: string;
  membershipId?: string;
  amount: number;
  date: string;
  method: PaymentMethod;
  notes?: string;
  /**
   * Si el pago activó o renovó un plan: cómo estaba el plan antes, para poder deshacerlo al
   * eliminar el pago. `prev: null` = el plan se creó activo con este pago (vuelve a pendiente).
   */
  undo?: {
    membershipId: string;
    prev: Pick<Membership, "status" | "startDate" | "endDate" | "creditsRemaining"> | null;
  };
}

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  transferencia: "Transferencia",
  domiciliacion: "Domiciliación",
  otro: "Otro",
};

export const MEMBERSHIP_UI_LABEL: Record<MembershipUiStatus, string> = {
  active: "Activo",
  expiring_soon: "Expira pronto",
  expired: "Expirado",
  pending: "Pendiente de pago",
  none: "Sin plan",
};

// ---- PRs / Benchmarks ----

export type ExerciseCategory =
  | "fuerza"
  | "olimpico"
  | "benchmark_wod"
  | "gimnastico"
  | "cardio"
  | "otro";

export type ExerciseUnit = "kg" | "tiempo" | "reps" | "metros";

export interface Exercise extends BaseEntity {
  tenantId: string;
  name: string;
  category: ExerciseCategory;
  unit: ExerciseUnit;
  isCustom: boolean;
  /** Otros nombres con los que se escribe en el WOD (ej. "Peso muerto" para Deadlift). */
  aliases?: string[];
}

/**
 * Nota de un coach sobre un socio (solo la ve el staff). Si lleva ejercicio, avisa al
 * coach en las clases cuyo WOD tenga ese ejercicio.
 */
export interface CoachNote extends BaseEntity {
  tenantId: string;
  /** Socio sobre el que es la nota (no se usa `userId` para que el socio no pueda leerla). */
  memberId: string;
  authorId: string;
  exerciseId?: string;
  text: string;
}

export interface PersonalRecord extends BaseEntity {
  tenantId: string;
  userId: string;
  exerciseId: string;
  value: number;
  rx: boolean;
  date: string;
  notes?: string;
}

export const EXERCISE_CATEGORY_LABEL: Record<ExerciseCategory, string> = {
  fuerza: "Fuerza",
  olimpico: "Olímpicos",
  benchmark_wod: "Benchmark WODs",
  gimnastico: "Gimnásticos",
  cardio: "Cardio",
  otro: "Otros",
};

export const EXERCISE_UNIT_LABEL: Record<ExerciseUnit, string> = {
  kg: "kg",
  tiempo: "tiempo",
  reps: "reps",
  metros: "m",
};

// ---- Feed ----

export type PostType = "aviso" | "consejo" | "receta" | "wod";

export interface Post extends BaseEntity {
  tenantId: string;
  authorId: string;
  type: PostType;
  title: string;
  content: string;
  imageUrl?: string;
  pinned: boolean;
}

export const POST_TYPE_LABEL: Record<PostType, string> = {
  aviso: "Aviso",
  consejo: "Consejo",
  receta: "Receta",
  wod: "WOD",
};

// ---- WODs ----

export type WodBlockType = "calentamiento" | "fuerza" | "metcon" | "accesorio";

export interface WodBlock {
  type: WodBlockType;
  content: string;
}

export interface Wod extends BaseEntity {
  tenantId: string;
  date: string; // YYYY-MM-DD
  title: string;
  blocks: WodBlock[];
  publishedBy?: string;
  published: boolean;
  /** Si lo puso el ciclo de programación, su id (al editar el día a mano se quita). */
  cycleId?: string;
}

/** Día de un ciclo de programación. */
export interface WodCycleDay {
  title: string;
  blocks: WodBlock[];
}

/**
 * Ciclo de programación: N semanas de WODs que se repiten. La semana 1 empieza el lunes
 * de `startDate`; al terminar la última semana, vuelve a la 1.
 */
export interface WodCycle extends BaseEntity {
  tenantId: string;
  name: string;
  weeks: number;
  startDate: string;
  active: boolean;
  /** Clave "semana-día" (día 1 = lunes … 7 = domingo). */
  days: Record<string, WodCycleDay>;
}

export const WOD_BLOCK_LABEL: Record<WodBlockType, string> = {
  calentamiento: "Calentamiento",
  fuerza: "Fuerza",
  metcon: "MetCon",
  accesorio: "Accesorio",
};

// ---- Notificaciones ----

export type NotificationType =
  | "waitlist_promoted"
  | "waitlist_offer"
  | "waitlist_offer_expired"
  | "membership_expiring"
  | "membership_expired"
  | "session_cancelled"
  | "new_post"
  | "challenge_completed"
  | "program_assigned"
  | "order_ready"
  | "platform_new_box"
  | "booking_week_open"
  /** Se registró con "Crear mi gimnasio" pero ya figuraba como socio/coach: se lo sumó a ese gimnasio. */
  | "joined_existing_box";

export interface Notification extends BaseEntity {
  tenantId: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  read: boolean;
  linkTo?: string;
  /** Clave estable para evitar duplicados (ej: `expiring:<membershipId>`). */
  dedupeKey?: string;
}

// ---- Retos ----

export type ChallengeType = "attendance" | "benchmark";
export type ChallengeStatus = "draft" | "active" | "finished";

export interface Challenge extends BaseEntity {
  tenantId: string;
  title: string;
  description: string;
  type: ChallengeType;
  /** attendance → nº de check-ins objetivo; benchmark → exerciseId */
  goal: number | string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  status: ChallengeStatus;
  badge: string; // emoji o nombre lucide
}

export interface ChallengeParticipant extends BaseEntity {
  tenantId: string;
  challengeId: string;
  userId: string;
  progress: number;
  completedAt?: string;
}

// ---- Rutinas / Programas ----

export type ProgramLevel = "iniciacion" | "intermedio" | "avanzado";
export const PROGRAM_LEVEL_LABEL: Record<ProgramLevel, string> = {
  iniciacion: "Iniciación",
  intermedio: "Intermedio",
  avanzado: "Avanzado",
};

export interface Program extends BaseEntity {
  tenantId: string;
  title: string;
  description: string;
  weeks: number;
  level: ProgramLevel;
  createdBy: string;
}

export interface ProgramSession extends BaseEntity {
  tenantId: string;
  programId: string;
  weekNumber: number;
  dayNumber: number; // 1..7
  title: string;
  blocks: WodBlock[];
}

export type AssignmentStatus = "active" | "completed" | "abandoned";

export interface ProgramAssignment extends BaseEntity {
  tenantId: string;
  programId: string;
  userId: string;
  assignedBy: string;
  startDate: string; // YYYY-MM-DD
  status: AssignmentStatus;
}

export interface ProgramProgress extends BaseEntity {
  tenantId: string;
  assignmentId: string;
  programSessionId: string;
  completedAt: string;
  notes?: string;
}

// ---- Tienda ----

export type ProductCategory = "ropa" | "suplementacion" | "accesorios" | "otro";
export const PRODUCT_CATEGORY_LABEL: Record<ProductCategory, string> = {
  ropa: "Ropa",
  suplementacion: "Suplementación",
  accesorios: "Accesorios",
  otro: "Otro",
};

export interface Product extends BaseEntity {
  tenantId: string;
  name: string;
  description: string;
  price: number;
  imageUrl?: string;
  category: ProductCategory;
  /** null = ilimitado */
  stock: number | null;
  active: boolean;
}

export interface OrderItem {
  productId: string;
  qty: number;
  priceAtOrder: number;
  name: string;
}

export type OrderStatus = "pendiente" | "listo" | "entregado" | "cancelado";
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pendiente: "Pendiente",
  listo: "Listo para recoger",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

export interface Order extends BaseEntity {
  tenantId: string;
  userId: string;
  items: OrderItem[];
  total: number;
  status: OrderStatus;
  pickupNotes?: string;
  paidAt?: string;
}

// ---- Salud / Progreso ----

export interface BodyMeasurements {
  chest?: number;
  waist?: number;
  hip?: number;
  arm?: number;
  thigh?: number;
}

export interface BodyMetric extends BaseEntity {
  tenantId: string;
  userId: string;
  date: string; // YYYY-MM-DD
  weightKg?: number;
  bodyFatPct?: number;
  restingHr?: number;
  measurements?: BodyMeasurements;
  notes?: string;
}
