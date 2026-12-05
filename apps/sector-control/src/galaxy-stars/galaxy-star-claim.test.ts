import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { GALAXY_BASE_STAR_COUNT } from "@border-empires/shared";

import { account, CONSENT, createHostingHarness } from "../hosting-test-support.js";
import { registerHostingRoutes } from "../http-routes/hosting-routes.js";
import { registerSectorListingRoutes } from "../http-routes/sector-listing-routes.js";
import type { SectorListingService } from "../sector-boards/sector-listing-service.js";
import { openSectorRecord } from "../sector-boards/sector-board-test-support.js";
import { backfillGalaxyStars, galaxyStarsView } from "./galaxy-star-claim.js";

describe("galaxy stars for hosted sectors", () => {
  const apps: Array<{ close: () => Promise<unknown> }> = [];
  afterEach(async () => { while (apps.length > 0) await apps.pop()?.close(); });

  const start = async () => {
    const h = await createHostingHarness();
    const app = Fastify();
    apps.push(app);
    registerHostingRoutes(app, {
      service: h.service,
      verifyIdToken: async (token) => (token.startsWith("token-") ? account(token.slice(6)) : undefined),
      parsePaymentWebhook: async () => undefined,
      onWebhookRejected: () => undefined
    });
    registerSectorListingRoutes(app, {} as SectorListingService, () => galaxyStarsView(h.store));
    const order = (uid: string, extra: object = {}) =>
      app.inject({ method: "POST", url: "/hosting/orders", headers: { authorization: `Bearer token-${uid}` }, payload: { mapStyle: "continents", mapSize: "standard", visibility: "open", consent: CONSENT, ...extra } });
    const bar = (uid: string, extra: object = {}) =>
      app.inject({ method: "POST", url: "/hosting/funding-bars", headers: { authorization: `Bearer token-${uid}` }, payload: { mapStyle: "continents", mapSize: "standard", visibility: "open", ...extra } });
    return { h, app, order, bar };
  };

  it("puts the sector on the star the host picked, and refuses that star to the next host", async () => {
    const { h, order, bar } = await start();
    const first = await order("host-a", { starIndex: 17 });
    expect(first.statusCode).toBe(200);
    const sectorId = (first.json() as { sector: { sectorId: string } }).sector.sectorId;
    expect(h.store.getSector(sectorId)?.starIndex).toBe(17);

    const second = await order("host-b", { starIndex: 17 });
    expect(second.statusCode).toBe(409);
    expect(second.json()).toMatchObject({ ok: false, code: "STAR_TAKEN" });
    expect((await bar("host-c", { starIndex: 17 })).json()).toMatchObject({ code: "STAR_TAKEN" });
    const opened = await bar("host-c", { starIndex: 18 });
    expect(opened.statusCode).toBe(200);
    expect(h.store.heldGalaxyStars().sort((a, b) => a - b)).toEqual([17, 18]);
  });

  it("picks a free star for an order that names none, and refuses a star that is not a star", async () => {
    const { h, order } = await start();
    const named = (await order("host-a", { starIndex: 3 })).json() as { sector: { sectorId: string } };
    const unnamed = (await order("host-b")).json() as { sector: { sectorId: string } };
    const star = h.store.getSector(unnamed.sector.sectorId)?.starIndex;
    expect(star).toBeTypeOf("number");
    expect(star).not.toBe(h.store.getSector(named.sector.sectorId)?.starIndex);
    for (const starIndex of [-1, 2.5, "4", GALAXY_BASE_STAR_COUNT * 1_000]) {
      expect((await order("host-c", { starIndex })).statusCode, String(starIndex)).toBe(400);
    }
    // A real index the galaxy does not have yet is not a star either.
    expect((await order("host-c", { starIndex: GALAXY_BASE_STAR_COUNT + 50 })).json()).toMatchObject({ code: "STAR_TAKEN" });
  });

  it("frees a cancelled order's star", async () => {
    const { h, order } = await start();
    const sectorId = ((await order("host-a", { starIndex: 9 })).json() as { sector: { sectorId: string } }).sector.sectorId;
    h.store.transitionSector(sectorId, ["awaiting_payment"], { state: "cancelled" }, Date.now());
    expect(h.store.heldGalaxyStars()).toEqual([]);
    expect((await order("host-b", { starIndex: 9 })).statusCode).toBe(200);
  });

  it("serves the galaxy's star count and the taken stars, with nothing about who holds them", async () => {
    const { app, order } = await start();
    await order("host-a", { starIndex: 40 });
    await order("host-b", { starIndex: 2 });
    const galaxy = await app.inject({ method: "GET", url: "/hosting/galaxy" });
    expect(galaxy.statusCode).toBe(200);
    expect(galaxy.json()).toEqual({ ok: true, starCount: GALAXY_BASE_STAR_COUNT, held: [2, 40] });
  });

  it("gives sectors from before stars a star each, once, and leaves ended ones holding theirs", async () => {
    const { h } = await start();
    const now = Date.now();
    h.store.insertSector(openSectorRecord("s-old-1", { createdAt: now - 2, updatedAt: now }));
    h.store.insertSector(openSectorRecord("s-old-2", { createdAt: now - 1, updatedAt: now, state: "ended" }));
    h.store.insertSector(openSectorRecord("s-gone", { createdAt: now, updatedAt: now, state: "cancelled" }));
    expect(backfillGalaxyStars(h.store)).toBe(2);
    const stars = ["s-old-1", "s-old-2"].map((id) => h.store.getSector(id)?.starIndex);
    expect(stars.every((star) => typeof star === "number")).toBe(true);
    expect(new Set(stars).size).toBe(2);
    expect(h.store.getSector("s-gone")?.starIndex).toBeUndefined();
    expect(backfillGalaxyStars(h.store)).toBe(0);
  });
});
