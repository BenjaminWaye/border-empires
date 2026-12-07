// GET /admin/house-reports: the House-thread reports players filed (house-safety-handler.ts), newest first, for
// review. Read-only, so any admin path is accepted (admin-auth.ts). `?limit=` caps the list (default 100, max 1000).
// Split out of http-routes.ts, which is near the file-line cap.
import type { FastifyInstance, FastifyRequest } from "fastify";

import type { HouseReport, HouseSafetyStore } from "../house-safety/house-safety-store.js";

export const ADMIN_HOUSE_REPORTS_DEFAULT_LIMIT = 100;
export const ADMIN_HOUSE_REPORTS_MAX_LIMIT = 1_000;

export type AdminHouseReportsResponse = { ok: true; total: number; reports: HouseReport[] } | { ok: false; error: string };

export type RegisterAdminHouseReportsRouteDeps = {
  adminRequestAuthorized: (request: FastifyRequest) => Promise<boolean>;
  houseSafety: Pick<HouseSafetyStore, "listReports" | "reportCount">;
};

export const adminHouseReportsLimit = (raw: unknown): number => {
  const parsed = typeof raw === "string" ? Number.parseInt(raw, 10) : Number.NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) return ADMIN_HOUSE_REPORTS_DEFAULT_LIMIT;
  return Math.min(parsed, ADMIN_HOUSE_REPORTS_MAX_LIMIT);
};

export const registerAdminHouseReportsRoute = (app: FastifyInstance, deps: RegisterAdminHouseReportsRouteDeps): void => {
  app.get("/admin/house-reports", async (request, reply): Promise<AdminHouseReportsResponse> => {
    if (!(await deps.adminRequestAuthorized(request))) {
      reply.code(401);
      return { ok: false, error: "unauthorized" };
    }
    const limit = adminHouseReportsLimit((request.query as Record<string, unknown> | undefined)?.limit);
    return { ok: true, total: deps.houseSafety.reportCount(), reports: deps.houseSafety.listReports(limit) };
  });
};
