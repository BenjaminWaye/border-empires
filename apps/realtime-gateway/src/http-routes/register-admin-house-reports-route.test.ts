import Fastify from "fastify";
import { describe, expect, it } from "vitest";

import { InMemoryHouseSafetyStore } from "../house-safety/house-safety-store.js";
import { ADMIN_HOUSE_REPORTS_DEFAULT_LIMIT, ADMIN_HOUSE_REPORTS_MAX_LIMIT, adminHouseReportsLimit, registerAdminHouseReportsRoute } from "./register-admin-house-reports-route.js";

const build = (authorized: boolean) => {
  const app = Fastify();
  const houseSafety = new InMemoryHouseSafetyStore();
  houseSafety.addReport({ reporterId: "p1", reportedPlayerId: "p2", reason: "abuse", at: 1, entryId: 4, entryText: "rude" });
  houseSafety.addReport({ reporterId: "p3", reportedPlayerId: "p2", reason: "spam", at: 2 });
  registerAdminHouseReportsRoute(app, { adminRequestAuthorized: async () => authorized, houseSafety });
  return app;
};

describe("GET /admin/house-reports", () => {
  it("refuses an unauthorized caller", async () => {
    const response = await build(false).inject({ method: "GET", url: "/admin/house-reports" });
    expect(response.statusCode).toBe(401);
  });

  it("lists reports newest first with the total, capped by ?limit", async () => {
    const response = await build(true).inject({ method: "GET", url: "/admin/house-reports?limit=1" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true, total: 2, reports: [expect.objectContaining({ reporterId: "p3", reason: "spam" })] });
  });

  it("clamps the limit", () => {
    expect(adminHouseReportsLimit(undefined)).toBe(ADMIN_HOUSE_REPORTS_DEFAULT_LIMIT);
    expect(adminHouseReportsLimit("0")).toBe(ADMIN_HOUSE_REPORTS_DEFAULT_LIMIT);
    expect(adminHouseReportsLimit("abc")).toBe(ADMIN_HOUSE_REPORTS_DEFAULT_LIMIT);
    expect(adminHouseReportsLimit("99999")).toBe(ADMIN_HOUSE_REPORTS_MAX_LIMIT);
  });
});
