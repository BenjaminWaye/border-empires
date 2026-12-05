import { HOSTED_GALAXY_CREDIT_AUDIENCE, HOSTED_SECTOR_TICKET_ISSUER, type HostedGalaxyCrowning } from "@border-empires/shared";
import type { SeasonArchiveRow } from "@border-empires/sim-protocol";
import Fastify from "fastify";
import { exportSPKI, generateKeyPair, SignJWT } from "jose";
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import { resolveGalaxyHoldingsByOwner } from "../galaxy-holdings/galaxy-holdings.js";
import { createGalaxyArchiveSource, createHostedArchiveRows, HOSTED_BINDING_TTL_MS } from "./hosted-galaxy-archives.js";
import { createHostedGalaxyCreditVerifier, registerHostedGalaxyCreditRoute } from "./hosted-galaxy-credit-route.js";
import { InMemoryHostedGalaxyCrowningStore, type HostedGalaxyCrowningStore } from "./hosted-galaxy-crowning-store.js";
import { hostedGalaxyCreditCounters } from "./hosted-galaxy-credit-counters.js";
import { SqliteHostedGalaxyCrowningStore } from "../sqlite-hosted-galaxy-crowning-store.js";
import { lastEndedSeasonSequence, wireHostedGalaxyCredit } from "./wire-hosted-galaxy-credit.js";

// Vitest's bundler can't resolve `node:sqlite` statically; load it at runtime.
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync: new (path: string) => ConstructorParameters<typeof SqliteHostedGalaxyCrowningStore>[0];
};

const CROWNING: HostedGalaxyCrowning = {
  sectorId: "s-open",
  seasonId: "season-1",
  crownedAt: 5_000,
  endedAt: 5_000,
  winner: { authUid: "uid-winner", playerId: "p-7", playerName: "House Vael", objectiveId: "TOWN_CONTROL", objectiveName: "Town Control" },
  galaxyTiers: [
    { authUid: "uid-second", playerId: "p-8", playerName: "House Orr", tier: "OUTPOST", specialization: "TRADE" },
    { authUid: "uid-stranger", playerId: "p-9", playerName: "House Nobody", tier: "STIPEND", influence: 30 }
  ]
};

const keys = async () => {
  const pair = await generateKeyPair("EdDSA", { crv: "Ed25519" });
  const publicKey = (await exportSPKI(pair.publicKey)).replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  return { ...pair, publicKeyBase64: publicKey };
};

const sign = (privateKey: CryptoKey, crowning: unknown, audience = HOSTED_GALAXY_CREDIT_AUDIENCE) =>
  new SignJWT({ crowning }).setProtectedHeader({ alg: "EdDSA" }).setIssuer(HOSTED_SECTOR_TICKET_ISSUER).setAudience(audience)
    .setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1000) + 600).sign(privateKey);

const publicArchive = (seasonId: string, seasonSequence: number): SeasonArchiveRow => ({
  seasonId, seasonSequence, endedAt: 1, updatedAt: 1, mostTerritory: [], mostPoints: [], longestSurvivalMs: [], replayEvents: [],
  winner: { playerId: "main-1", playerName: "House Main", crownedAt: 1, objectiveId: "TOWN_CONTROL", objectiveName: "Town Control" }
});

// Main-gateway accounts: the winner and the runner-up have played here; the stranger never has.
const BINDINGS = new Map([["uid-winner", "main-7"], ["uid-second", "main-8"]]);
const authBindingStore = {
  getByUid: async (uid: string) => (BINDINGS.has(uid) ? { uid, playerId: BINDINGS.get(uid) as string } : undefined),
  getByPlayerId: async (playerId: string) => {
    const uid = [...BINDINGS].find(([, id]) => id === playerId)?.[0];
    return uid ? { uid, playerId } : undefined;
  }
} as unknown as Parameters<typeof resolveGalaxyHoldingsByOwner>[0]["authBindingStore"];

const startRoute = async (publicKeyBase64: string, store: HostedGalaxyCrowningStore = new InMemoryHostedGalaxyCrowningStore()) => {
  const events: string[] = [];
  const app = Fastify();
  registerHostedGalaxyCreditRoute(app, {
    verify: createHostedGalaxyCreditVerifier(publicKeyBase64), store, lastEndedSeasonSequence: async () => 3, now: () => 9_000,
    onEvent: (event) => { events.push(event); }
  });
  const post = (credit: unknown) => app.inject({ method: "POST", url: "/galaxy/hosted-crownings", payload: { credit } });
  return { store, events, post };
};

describe("galaxy credit for open hosted sectors", () => {
  it("credits a crowning signed by the hosting service, once", async () => {
    const hosting = await keys();
    const { store, events, post } = await startRoute(hosting.publicKeyBase64);
    const credit = await sign(hosting.privateKey, CROWNING);
    expect((await post(credit)).json()).toEqual({ ok: true, recorded: true });
    // The hosting service retries until it hears back; a second delivery changes nothing.
    expect((await post(credit)).json()).toEqual({ ok: true, recorded: false });
    expect(await store.list()).toEqual([{ crowning: CROWNING, afterSeasonSequence: 3, receivedAt: 9_000 }]);
    expect(events).toEqual(["hosted_galaxy_credit_recorded", "hosted_galaxy_credit_duplicate"]);
  });

  it("refuses a credit signed by anyone else, a membership ticket, or a malformed crowning", async () => {
    const hosting = await keys();
    const stranger = await keys();
    const { store, events, post } = await startRoute(hosting.publicKeyBase64);
    expect((await post(await sign(stranger.privateKey, CROWNING))).statusCode).toBe(401);
    expect((await post(await sign(hosting.privateKey, CROWNING, "sector:s-open"))).statusCode).toBe(401);
    expect((await post("not-a-token")).statusCode).toBe(401);
    expect((await post(await sign(hosting.privateKey, { ...CROWNING, winner: { ...CROWNING.winner, objectiveId: "BRIBERY" } }))).statusCode).toBe(400);
    expect(await store.list()).toEqual([]);
    expect(events.every((event) => event === "hosted_galaxy_credit_rejected")).toBe(true);
  });

  it("gives the winner a Planet and the runner-up an Outpost on the main gateway's galaxy, by account", async () => {
    const store = new InMemoryHostedGalaxyCrowningStore();
    await store.record({ crowning: CROWNING, afterSeasonSequence: 1, receivedAt: 9_000 });
    const listSeasonArchives = createGalaxyArchiveSource({
      listSeasonArchives: async () => [publicArchive("season-1", 1)],
      hostedRows: createHostedArchiveRows({ store, playerIdFor: async (uid) => BINDINGS.get(uid) })
    });
    const archives = await listSeasonArchives();
    expect(archives.map((archive) => archive.seasonId)).toEqual(["season-1", "hosted-s-open"]);
    expect(archives[1]?.winner?.playerId).toBe("main-7");
    // An account that has never signed in here holds nothing yet, and nobody else gets it.
    expect(archives[1]?.galaxyTiers?.map((tier) => tier.playerId)).toEqual(["main-8", "hosted-account:uid-stranger"]);

    const holdings = await resolveGalaxyHoldingsByOwner({ listSeasonArchives, authBindingStore });
    expect(holdings.get("uid-winner")).toEqual([expect.objectContaining({ seasonId: "hosted-s-open", tier: "PLANET" })]);
    expect(holdings.get("uid-second")).toEqual([expect.objectContaining({ seasonId: "hosted-s-open", tier: "OUTPOST", specialization: "TRADE" })]);
    expect(holdings.has("uid-stranger")).toBe(false);
  });

  it("files a credit after the last public contest that has ended", () => {
    expect(lastEndedSeasonSequence({ status: "active", seasonSequence: 4 })).toBe(3);
    expect(lastEndedSeasonSequence({ status: "ended", seasonSequence: 4 })).toBe(4);
  });

  // Regression (PR #3149 review): without HOSTED_GALAXY_CREDIT_PUBLIC_KEY the
  // credited rows vanished from the galaxy, so unsetting or rotating the key
  // took Planets away. Only the receiving route needs the key.
  it("keeps counting credits already recorded when the key is not set, and takes no new ones", async () => {
    const store = new InMemoryHostedGalaxyCrowningStore();
    await store.record({ crowning: CROWNING, afterSeasonSequence: 1, receivedAt: 9_000 });
    const wiring = await wireHostedGalaxyCredit({
      publicKey: undefined, storeOptions: {}, existingStore: store,
      getCurrentSeasonSummary: async () => { throw new Error("not needed"); },
      authBindingStore: { getByUid: async (uid) => (BINDINGS.has(uid) ? { uid, playerId: BINDINGS.get(uid) as string } : undefined) } as Parameters<typeof wireHostedGalaxyCredit>[0]["authBindingStore"]
    });
    expect(wiring.route).toBeUndefined();
    const archives = await wiring.withHostedCrownings(async () => [publicArchive("season-1", 1)])();
    expect(archives.map((archive) => archive.seasonId)).toEqual(["season-1", "hosted-s-open"]);
  });

  // Regression (PR #3149 second review): the 30 s reuse also kept "no account
  // yet" placeholders, so a hosted winner's first login here showed no Duke title.
  it("matches an account that signs in here at once, and reuses found accounts for a short window", async () => {
    const store = new InMemoryHostedGalaxyCrowningStore();
    await store.record({ crowning: CROWNING, afterSeasonSequence: 1, receivedAt: 9_000 });
    const bindings = new Map<string, string>([["uid-second", "main-8"]]);
    const looked: string[] = [];
    let clock = 0;
    const rows = createHostedArchiveRows({ store, now: () => clock, playerIdFor: async (uid) => { looked.push(uid); return bindings.get(uid); } });
    expect((await rows())[0]?.winner?.playerId).toBe("hosted-account:uid-winner");
    // The winner signs in here for the first time: the next read already holds the Planet.
    bindings.set("uid-winner", "main-7");
    looked.length = 0;
    expect((await rows())[0]?.winner?.playerId).toBe("main-7");
    // Found accounts were not asked again; the one with no account yet was.
    expect(looked.sort()).toEqual(["uid-stranger", "uid-winner"]);
    looked.length = 0;
    await rows();
    expect(looked).toEqual(["uid-stranger"]);
    // A new credit is in the very next read.
    await store.record({ crowning: { ...CROWNING, sectorId: "s-two" }, afterSeasonSequence: 1, receivedAt: 9_500 });
    expect((await rows()).map((row) => row.seasonId)).toEqual(["hosted-s-open", "hosted-s-two"]);
    // Past the window, found accounts are asked again (a binding can be deleted).
    clock = HOSTED_BINDING_TTL_MS;
    looked.length = 0;
    await rows();
    expect(new Set(looked)).toEqual(new Set(["uid-winner", "uid-second", "uid-stranger"]));
  });

  // Regression (PR #3149 second review): a repeat credit for a sector whose
  // stored row no longer parses answered ok, so the hosting service marked it
  // credited while the galaxy left it out.
  it("refuses a repeat credit when the stored crowning can no longer be read, and counts it", async () => {
    const hosting = await keys();
    const db = new DatabaseSync(":memory:");
    const store = new SqliteHostedGalaxyCrowningStore(db);
    await store.applySchema();
    db.prepare("INSERT INTO hosted_galaxy_crownings (sector_id, crowning_json, after_season_sequence, received_at) VALUES (?, ?, 1, 1)").run("s-open", "{torn");
    const { events, post } = await startRoute(hosting.publicKeyBase64, store);
    const before = hostedGalaxyCreditCounters.snapshot().stored_unreadable;
    const response = await post(await sign(hosting.privateKey, CROWNING));
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ ok: false, error: "stored_crowning_unreadable" });
    expect(events).toEqual(["hosted_galaxy_credit_stored_unreadable"]);
    expect(hostedGalaxyCreditCounters.snapshot().stored_unreadable).toBe(before + 1);
  });
});
