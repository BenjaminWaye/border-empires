import { HOSTED_CROWNING_NOT_CROWNED, type HostedGalaxyCrowning } from "@border-empires/shared";
import Fastify from "fastify";
import { describe, expect, it } from "vitest";

import { registerHostedCrowningRoute } from "./register-hosted-crowning-route.js";

const CROWNING: HostedGalaxyCrowning = {
  sectorId: "s-open", seasonId: "season-1", crownedAt: 5_000, endedAt: 5_000,
  winner: { authUid: "uid-1", playerId: "p-1", playerName: "House Vael", objectiveId: "TOWN_CONTROL", objectiveName: "Town Control" },
  galaxyTiers: []
};

const setup = (readCrowning: () => Promise<HostedGalaxyCrowning | undefined>) => {
  const app = Fastify();
  registerHostedCrowningRoute(app, { adminAuthorized: (header) => header === "Bearer sector-admin", readCrowning });
  return (authorization?: string) => app.inject({ method: "GET", url: "/admin/hosted/crowning", ...(authorization ? { headers: { authorization } } : {}) });
};

describe("GET /admin/hosted/crowning", () => {
  it("names the winner's account only behind the sector's admin token", async () => {
    const get = setup(async () => CROWNING);
    expect((await get()).statusCode).toBe(401);
    expect((await get("Bearer other")).statusCode).toBe(401);
    expect((await get("Bearer sector-admin")).json()).toEqual({ ok: true, crowning: CROWNING });
  });

  // The hosting service tells "not crowned yet" from "no such route" by this body alone.
  it("answers not_crowned before the crowning, unlike a server without the route", async () => {
    const response = await setup(async () => undefined)("Bearer sector-admin");
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ ok: false, error: HOSTED_CROWNING_NOT_CROWNED });
    const withoutRoute = await Fastify().inject({ method: "GET", url: "/admin/hosted/crowning" });
    expect(withoutRoute.statusCode).toBe(404);
    expect((withoutRoute.json() as { error?: unknown }).error).not.toBe(HOSTED_CROWNING_NOT_CROWNED);
  });

  it("answers 503 when the crowning cannot be read", async () => {
    expect((await setup(async () => { throw new Error("sim down"); })("Bearer sector-admin")).statusCode).toBe(503);
  });
});
