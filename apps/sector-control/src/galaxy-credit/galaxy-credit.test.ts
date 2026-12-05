import { createRequire } from "node:module";
import type { DatabaseSync as Database } from "node:sqlite";

import { HOSTED_GALAXY_CREDIT_AUDIENCE } from "@border-empires/shared";
import { decodeJwt } from "jose";
import { describe, expect, it } from "vitest";

import { FakeServerProvider } from "../providers/fake-providers.js";
import type { HostingAlertKind } from "../providers/providers.js";
import { openSectorRecord } from "../sector-boards/sector-board-test-support.js";
import { SqliteHostingStore } from "../hosting-store/sqlite-hosting-store.js";
import { createHostingHarness } from "../hosting-test-support.js";
import { createGalaxyCreditor, createGalaxyCreditSigner } from "./galaxy-credit.js";
import { SqliteGalaxyCreditLog } from "./galaxy-credit-log.js";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: typeof Database };

const crowningOf = (sectorId: string) => ({
  sectorId, seasonId: "season-1", crownedAt: 5_000, endedAt: 5_000,
  winner: { authUid: "uid-1", playerId: "p-1", playerName: "House Vael", objectiveId: "TOWN_CONTROL", objectiveName: "Town Control" },
  galaxyTiers: []
});

const setup = async () => {
  const { ticketPrivateKeyPem } = await createHostingHarness();
  const db = new DatabaseSync(":memory:");
  const store = new SqliteHostingStore(db);
  store.applySchema();
  const log = new SqliteGalaxyCreditLog(db);
  log.applySchema();
  const servers = new FakeServerProvider();
  const posted: string[] = [];
  const alerts: HostingAlertKind[] = [];
  let gatewayUp = true;
  const creditor = createGalaxyCreditor({
    store, servers, log, url: "https://api.example/galaxy/hosted-crownings", alert: (kind) => { alerts.push(kind); }, now: () => 9_000,
    sign: createGalaxyCreditSigner(ticketPrivateKeyPem, () => Date.now()),
    post: async (_url, body) => {
      if (!gatewayUp) return { status: 503, body: undefined };
      posted.push(body.credit);
      return { status: 200, body: { ok: true, recorded: true } };
    }
  });
  return { store, servers, log, posted, alerts, creditor, setGatewayUp: (up: boolean) => { gatewayUp = up; } };
};

// Owner decision 2026-11-30: an open sector's winner counts in the galaxy; a private one earns nothing.
describe("galaxy credit", () => {
  it("credits an open sector's crowning once, signed for the galaxy, and never a private sector's", async () => {
    const h = await setup();
    h.store.insertSector(openSectorRecord("s-open", { state: "ended", endedAt: 4_000 }));
    h.store.insertSector(openSectorRecord("s-private", { state: "ended", endedAt: 4_000, visibility: undefined, hostUid: "host-2" }));
    h.store.insertSector(openSectorRecord("s-running", { hostUid: "host-3" }));
    for (const id of ["s-open", "s-private", "s-running"]) h.servers.crownings.set(`${id}.sectors.invalid`, crowningOf(id));

    await h.creditor.runOnce();
    await h.creditor.runOnce();
    expect(h.posted).toHaveLength(1);
    const claims = decodeJwt(h.posted[0] as string);
    expect(claims.aud).toBe(HOSTED_GALAXY_CREDIT_AUDIENCE);
    expect(claims.crowning).toMatchObject({ sectorId: "s-open", winner: { authUid: "uid-1" } });
    expect(h.log.isCredited("s-open")).toBe(true);
    expect(h.log.isCredited("s-private")).toBe(false);
  });

  it("waits for a crowning, keeps trying while the gateway is down, and tells the owner once", async () => {
    const h = await setup();
    h.store.insertSector(openSectorRecord("s-open", { state: "ended", endedAt: 4_000 }));
    await h.creditor.runOnce();
    expect(h.alerts).toEqual([]);

    h.servers.crownings.set("s-open.sectors.invalid", crowningOf("s-open"));
    h.setGatewayUp(false);
    await h.creditor.runOnce();
    await h.creditor.runOnce();
    expect(h.alerts).toEqual(["galaxy_credit_failed"]);
    h.setGatewayUp(true);
    await h.creditor.runOnce();
    expect(h.posted).toHaveLength(1);
    expect(h.log.isCredited("s-open")).toBe(true);
  });

  it("refuses a crowning that names another sector", async () => {
    const h = await setup();
    h.store.insertSector(openSectorRecord("s-open", { state: "ended", endedAt: 4_000 }));
    h.servers.crownings.set("s-open.sectors.invalid", crowningOf("s-other"));
    await h.creditor.runOnce();
    expect(h.posted).toEqual([]);
    expect(h.alerts).toEqual(["galaxy_credit_failed"]);
  });
});
