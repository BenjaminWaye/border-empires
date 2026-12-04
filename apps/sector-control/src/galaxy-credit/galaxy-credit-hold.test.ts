// Regression (PR #3149 review): an ended open sector's server was deleted at
// the end of the look-around whether or not its galaxy credit had landed, so a
// credit that kept failing was lost without the owner hearing of it.
import { createRequire } from "node:module";
import type { DatabaseSync as Database } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { DEFAULT_HOSTING_CONFIG } from "../hosting-service/hosting-config.js";
import { createHostingReconciler, GALAXY_CREDIT_GRACE_MS } from "../hosting-service/hosting-reconciler.js";
import { SqliteHostingStore } from "../hosting-store/sqlite-hosting-store.js";
import { FakePaymentProvider, FakeServerProvider } from "../providers/fake-providers.js";
import type { HostingAlertKind } from "../providers/providers.js";
import { openSectorRecord } from "../sector-boards/sector-board-test-support.js";
import { createGalaxyCreditor, galaxyCreditOutstanding } from "./galaxy-credit.js";
import { SqliteGalaxyCreditLog } from "./galaxy-credit-log.js";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: typeof Database };

const ENDED_AT = 1_800_000_000_000;
const LOOK_AROUND_ENDS = ENDED_AT + DEFAULT_HOSTING_CONFIG.lookAroundMs;

const setup = () => {
  const db = new DatabaseSync(":memory:");
  const store = new SqliteHostingStore(db);
  store.applySchema();
  const log = new SqliteGalaxyCreditLog(db);
  log.applySchema();
  const servers = new FakeServerProvider();
  const alerts: Array<{ kind: HostingAlertKind; details: Record<string, string | number> }> = [];
  const clock = { now: ENDED_AT };
  const reconciler = createHostingReconciler({
    store, payment: new FakePaymentProvider(), servers, config: DEFAULT_HOSTING_CONFIG, now: () => clock.now,
    alert: (kind, details) => { alerts.push({ kind, details }); },
    galaxyCreditOutstanding: galaxyCreditOutstanding(log)
  });
  const creditor = createGalaxyCreditor({
    store, servers, log, url: "https://api.example/galaxy/hosted-crownings", now: () => clock.now,
    alert: (kind, details) => { alerts.push({ kind, details }); },
    sign: async () => "signed", post: async () => ({ status: 503, body: undefined })
  });
  const endSector = (sectorId: string, open = true) => {
    store.insertSector(openSectorRecord(sectorId, { state: "ended", endedAt: ENDED_AT, serverRef: `srv-${sectorId}`, visibility: open ? "open" : undefined, hostUid: `host-${sectorId}` }));
    servers.servers.set(`srv-${sectorId}`, `${sectorId}.sectors.invalid`);
  };
  /** One service pass: the reconciler, then the creditor (sector-control-app.ts). */
  const pass = async (): Promise<void> => {
    await reconciler.runOnce();
    await creditor.runOnce();
  };
  return { store, log, servers, alerts, clock, reconciler, pass, endSector };
};

describe("an ended open sector's server and its galaxy credit", () => {
  it("is deleted after the look-around once the credit has landed, as before", async () => {
    const h = setup();
    h.endSector("s-credited");
    h.endSector("s-private", false);
    h.log.markCredited("s-credited", ENDED_AT);
    h.clock.now = LOOK_AROUND_ENDS;
    await h.reconciler.runOnce();
    expect([...h.servers.servers.keys()]).toEqual([]);
    expect(h.alerts).toEqual([]);
  });

  it("is kept while the credit is outstanding, and deleted once it lands", async () => {
    const h = setup();
    h.endSector("s-open");
    h.clock.now = LOOK_AROUND_ENDS + GALAXY_CREDIT_GRACE_MS - 1;
    await h.reconciler.runOnce();
    expect(h.servers.servers.has("srv-s-open")).toBe(true);
    h.log.markCredited("s-open", h.clock.now);
    await h.reconciler.runOnce();
    expect(h.servers.servers.has("srv-s-open")).toBe(false);
    expect(h.alerts).toEqual([]);
  });

  it("is deleted without the credit after the grace, and the owner told once", async () => {
    const h = setup();
    h.endSector("s-open");
    h.clock.now = LOOK_AROUND_ENDS + GALAXY_CREDIT_GRACE_MS;
    await h.reconciler.runOnce();
    await h.reconciler.runOnce();
    expect(h.servers.servers.has("srv-s-open")).toBe(false);
    expect(h.store.getSector("s-open")?.state).toBe("deleted");
    expect(h.alerts).toEqual([{ kind: "galaxy_credit_abandoned", details: { sectorId: "s-open", endedAt: ENDED_AT } }]);
  });

  // Regression (PR #3149 second review): a crowned sector refunded afterwards
  // went through the plain teardown, skipping the hold and the alert.
  it("holds a sector refunded after it ended the same way, and alerts when it gives up", async () => {
    const h = setup();
    h.endSector("s-open");
    h.store.transitionSector("s-open", ["ended"], { state: "refunded" }, ENDED_AT);
    h.clock.now = ENDED_AT + 1;
    await h.reconciler.runOnce();
    expect(h.servers.servers.has("srv-s-open")).toBe(true);
    h.clock.now = LOOK_AROUND_ENDS + GALAXY_CREDIT_GRACE_MS;
    await h.reconciler.runOnce();
    await h.reconciler.runOnce();
    expect(h.servers.servers.has("srv-s-open")).toBe(false);
    expect(h.alerts).toEqual([{ kind: "galaxy_credit_abandoned", details: { sectorId: "s-open", endedAt: ENDED_AT } }]);
  });

  it("still deletes at once a refunded sector that never ended (nothing to credit)", async () => {
    const h = setup();
    h.store.insertSector(openSectorRecord("s-early", { state: "refunded", serverRef: "srv-s-early", hostUid: "host-early" }));
    h.servers.servers.set("srv-s-early", "s-early.sectors.invalid");
    await h.reconciler.runOnce();
    expect(h.servers.servers.has("srv-s-early")).toBe(false);
  });

  // Regression (PR #3149 second review): a server whose build has no crowning
  // route answers a bare 404 for ever, so holding it 3 days only cost money.
  it("gives up at once on a server without the crowning route, tells the owner once, and releases it", async () => {
    const h = setup();
    h.endSector("s-old");
    h.servers.missingCrowningRoutes.add("s-old.sectors.invalid");
    h.clock.now = ENDED_AT + 1;
    await h.pass();
    expect(h.log.isGivenUp("s-old")).toBe(true);
    expect(h.alerts.map((alert) => alert.kind)).toEqual(["galaxy_credit_abandoned"]);
    h.clock.now = LOOK_AROUND_ENDS;
    await h.pass();
    expect(h.servers.servers.has("srv-s-old")).toBe(false);
    expect(h.alerts.map((alert) => alert.kind)).toEqual(["galaxy_credit_abandoned"]);
  });
});
