/**
 * @file Días cerrados del gimnasio (festivos, vacaciones). Scoped por tenant.
 */
import type { ClosedDay } from "@/types";
import { sessionStore } from "../session";
import { BaseRepo } from "./base.repo";

export const closedDaysRepo = new BaseRepo<ClosedDay>("closed_days", {
  scoped: true,
  getTenantId: () => sessionStore.read()?.tenantId ?? null,
});
