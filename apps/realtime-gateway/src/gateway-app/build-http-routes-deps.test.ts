// Regression for a real bug: GET /api/activity's getPowerScore called
// ctx.simulationClient.getCurrentSeasonSummary() directly, bypassing the
// hydrateCurrentSeasonSummaryDisplayNames step that getCurrentSeasonSummary
// (a few lines above it) already applies. The sim's own leaderboard.overall
// only ever carries the anonymized "Empire XXXXXX" fallback name — a
// player's chosen display name lives only in the gateway's profileStore —
// so every named human player showed their anonymized name on the activity
// API regardless of what they'd actually set.
import { describe, expect, it } from "vitest";
import { createRecentGatewayEventLog } from "./recent-gateway-events.js";
import type { CurrentSeasonSummary, SeasonArchiveRow } from "@border-empires/sim-protocol";
import { anonymizedEmpireNameForId } from "@border-empires/shared";
import Fastify from "fastify";

import { buildGatewayHttpRoutesDeps, type BuildGatewayHttpRoutesDepsContext } from "./build-http-routes-deps.js";
import { InMemoryGatewayPlayerProfileStore } from "../player-profile-store/player-profile-store.js";
import { InMemorySectorWaitlistStore } from "../sector-waitlist-store/sector-waitlist-store.js";
import { InMemoryPlayerGrowthBaselineStore } from "../player-growth-baseline-store/player-growth-baseline-store.js";
import type { createSimulationClient } from "../sim-client/sim-client.js";
import { InMemoryHostedGalaxyCrowningStore } from "../hosted-galaxy-credit/hosted-galaxy-crowning-store.js";
import { wireHostedGalaxyCredit } from "../hosted-galaxy-credit/wire-hosted-galaxy-credit.js";

const opaquePlayerId = "AAAABBBBCCCCDDDDEEEE";

const buildSummary = (): CurrentSeasonSummary => {
  const overall = [
    { id: opaquePlayerId, name: anonymizedEmpireNameForId(opaquePlayerId), tiles: 5, incomePerMinute: 10, techs: 1, score: 17, rank: 1 }
  ];
  return {
    season: "season-1",
    seasonId: "season-1",
    seasonSequence: 1,
    status: "active",
    startedAt: 1_000,
    worldSeed: 42,
    rulesetId: "seasonal-default",
    // CurrentSeasonSummary carries both the nested `leaderboard.overall` and
    // a flattened top-level `overall` (same data, kept in sync by
    // hydrateCurrentSeasonSummaryDisplayNames) — populate both so this
    // fixture matches what world-status-snapshot.ts actually produces.
    leaderboard: { overall, byTiles: [], byIncome: [], byTechs: [] },
    overall,
    byTiles: [],
    byIncome: [],
    byTechs: [],
    seasonVictory: []
  } as CurrentSeasonSummary;
};

const buildMinimalCtx = (
  overrides: Partial<BuildGatewayHttpRoutesDepsContext>
): BuildGatewayHttpRoutesDepsContext => ({
  startupStartedAt: Date.now(),
  simulationSeedProfile: { mode: "empty" } as BuildGatewayHttpRoutesDepsContext["simulationSeedProfile"],
  simulationHealth: { connected: true, lastReadyAt: Date.now(), lastError: undefined },
  recentGatewayEventLog: createRecentGatewayEventLog(),
  buildAttackDebug: () => ({}) as ReturnType<BuildGatewayHttpRoutesDepsContext["buildAttackDebug"]>,
  buildAttackTraces: () => [],
  gatewayMetrics: { renderPrometheus: () => "" },
  simulationClient: {} as unknown as ReturnType<typeof createSimulationClient>,
  profileStore: new InMemoryGatewayPlayerProfileStore(),
  growthBaselineStore: new InMemoryPlayerGrowthBaselineStore(),
  resolveHttpBearerIdentity: async () => undefined,
  rallyLinkStore: {} as BuildGatewayHttpRoutesDepsContext["rallyLinkStore"],
  galaxyPlanetStore: {} as BuildGatewayHttpRoutesDepsContext["galaxyPlanetStore"],
  galaxyEconomyStore: {} as BuildGatewayHttpRoutesDepsContext["galaxyEconomyStore"],
  authBindingStore: {} as BuildGatewayHttpRoutesDepsContext["authBindingStore"],
  sovereignSiegeEngineStrikeStore: {} as BuildGatewayHttpRoutesDepsContext["sovereignSiegeEngineStrikeStore"],
  ...overrides
});

describe("buildGatewayHttpRoutesDeps activityApi.getPowerScore", () => {
  it("applies the player's real profile name, not the sim's anonymized fallback", async () => {
    const profileStore = new InMemoryGatewayPlayerProfileStore();
    await profileStore.setProfile(opaquePlayerId, "Real Chosen Name", "#ffffff");

    const summary = buildSummary();
    const ctx = buildMinimalCtx({
      getSocialSnapshot: () => ({
        players: [],
        allianceRecords: [],
        allianceRequests: [],
        activeAllianceBreaks: [],
        completedAllianceBreaks: [],
        truceRequests: [],
        activeTruces: [],
        truceLockouts: []
      }),
      profileStore,
      simulationClient: {
        getCurrentSeasonSummary: async () => summary,
        getActivityDashboard: async () => ({
          generatedAt: Date.now(),
          fortification: [],
          wars: [],
          territoryMomentum: [],
          biggestSwing24h: null,
          frontlineHotspots: []
        })
      } as unknown as ReturnType<typeof createSimulationClient>
    });

    const app = Fastify();
    const deps = buildGatewayHttpRoutesDeps(app, ctx);
    const powerScore = await deps.activityApi!.getPowerScore();

    expect(powerScore).toHaveLength(1);
    expect(powerScore[0]!.name).toBe("Real Chosen Name");
  });

  it("turns on Google sign-in for admin endpoints only when ADMIN_EMAIL is configured", () => {
    const simulationClient = {} as unknown as ReturnType<typeof createSimulationClient>;
    const withEmail = buildGatewayHttpRoutesDeps(Fastify(), buildMinimalCtx({ simulationClient, admin: { apiToken: "t", email: "admin@example.com" } }));
    expect(withEmail.adminApiToken).toBe("t");
    expect(withEmail.adminFirebaseAuth?.adminEmail).toBe("admin@example.com");
    const withoutEmail = buildGatewayHttpRoutesDeps(Fastify(), buildMinimalCtx({ simulationClient, admin: { apiToken: "t" } }));
    expect(withoutEmail.adminFirebaseAuth).toBeUndefined();
  });
});

describe("buildGatewayHttpRoutesDeps sectorBoard.getOccupancy", () => {
  const boardCtx = (profileStore: InMemoryGatewayPlayerProfileStore) =>
    buildMinimalCtx({
      profileStore,
      sectorWaitlistStore: new InMemorySectorWaitlistStore(),
      simulationClient: { getCurrentSeasonSummary: async () => buildSummary() } as unknown as ReturnType<typeof createSimulationClient>
    });

  // Regression: /sector/board's standings (Sector Map card, daily Discord
  // sector summary) read the sim's leaderboard unhydrated, so a named human
  // showed as "Empire XXXXXX" in the Discord Standings list.
  it("gives the sector board standings the player's real profile name", async () => {
    const profileStore = new InMemoryGatewayPlayerProfileStore();
    await profileStore.setProfile(opaquePlayerId, "Real Chosen Name", "#ffffff");

    const occupancy = await buildGatewayHttpRoutesDeps(Fastify(), boardCtx(profileStore)).sectorBoard!.getOccupancy();

    expect(occupancy.standings?.map((entry) => entry.name)).toEqual(["Real Chosen Name"]);
    expect(occupancy.playerIds).toEqual([opaquePlayerId]);
  });

  it("still answers with the simulation's names when the profile lookup fails", async () => {
    const profileStore = new InMemoryGatewayPlayerProfileStore();
    profileStore.getMany = async () => {
      throw new Error("profile store down");
    };

    const occupancy = await buildGatewayHttpRoutesDeps(Fastify({ logger: false }), boardCtx(profileStore)).sectorBoard!.getOccupancy();

    expect(occupancy.standings?.map((entry) => entry.name)).toEqual([anonymizedEmpireNameForId(opaquePlayerId)]);
    expect(occupancy.seasonId).toBe("season-1");
  });
});

// Regression (PR #3149 review): with the hosted galaxy wiring always present,
// the galaxy routes read listGalaxyArchives, which skipped the display-name
// hydration listSeasonArchives applies, so /hq/galaxy showed stale House names.
describe("buildGatewayHttpRoutesDeps listGalaxyArchives", () => {
  it("shows current House names on public and credited hosted archives alike", async () => {
    const profileStore = new InMemoryGatewayPlayerProfileStore();
    await profileStore.setProfile("main-1", "House Renamed", "#ffffff");
    await profileStore.setProfile("main-7", "House Vael Reborn", "#ffffff");
    const crowningStore = new InMemoryHostedGalaxyCrowningStore();
    await crowningStore.record({
      afterSeasonSequence: 1,
      receivedAt: 9_000,
      crowning: {
        sectorId: "s-open", seasonId: "season-1", crownedAt: 5_000, endedAt: 5_000,
        winner: { authUid: "uid-winner", playerId: "p-7", playerName: "House Vael", objectiveId: "TOWN_CONTROL", objectiveName: "Town Control" },
        galaxyTiers: []
      }
    });
    const hostedGalaxy = await wireHostedGalaxyCredit({
      publicKey: undefined,
      storeOptions: {},
      existingStore: crowningStore,
      getCurrentSeasonSummary: async () => buildSummary(),
      authBindingStore: { getByUid: async (uid: string) => (uid === "uid-winner" ? { uid, playerId: "main-7" } as Awaited<ReturnType<BuildGatewayHttpRoutesDepsContext["authBindingStore"]["getByUid"]>> : undefined) }
    });
    const publicArchive: SeasonArchiveRow = {
      seasonId: "season-1", seasonSequence: 1, endedAt: 1, updatedAt: 1, mostTerritory: [], mostPoints: [], longestSurvivalMs: [], replayEvents: [],
      winner: { playerId: "main-1", playerName: "House Old", crownedAt: 1, objectiveId: "TOWN_CONTROL", objectiveName: "Town Control" }
    };
    const simulationClient = { listSeasonArchives: async () => [publicArchive] } as unknown as ReturnType<typeof createSimulationClient>;
    const deps = buildGatewayHttpRoutesDeps(Fastify(), buildMinimalCtx({ profileStore, simulationClient, hostedGalaxy }));

    const archives = await deps.listGalaxyArchives!();
    expect(archives.map((archive) => [archive.seasonId, archive.winner?.playerName])).toEqual([
      ["season-1", "House Renamed"],
      ["hosted-s-open", "House Vael Reborn"]
    ]);
    // The non-galaxy readers keep the hydrated public archives as before.
    expect((await deps.listSeasonArchives()).map((archive) => archive.winner?.playerName)).toEqual(["House Renamed"]);
  });
});

describe("buildGatewayHttpRoutesDeps getAdminPlayers", () => {
  // Regression: the admin Players tab listed every human by their raw account
  // id, because the sim's admin rows only carry the id as a human's name.
  it("gives admin player rows the player's real profile name", async () => {
    const profileStore = new InMemoryGatewayPlayerProfileStore();
    await profileStore.setProfile(opaquePlayerId, "Real Chosen Name", "#ffffff");
    const rows = [
      { id: opaquePlayerId, name: opaquePlayerId, isAi: false },
      { id: "ai-1", name: "House Brassmoor", isAi: true }
    ];
    const simulationClient = { getAdminPlayers: async () => rows } as unknown as ReturnType<typeof createSimulationClient>;

    const players = await buildGatewayHttpRoutesDeps(Fastify(), buildMinimalCtx({ profileStore, simulationClient })).getAdminPlayers();

    expect(players.map((player) => player.name)).toEqual(["Real Chosen Name", "House Brassmoor"]);
  });

  it("keeps the sim's rows when the profile name lookup fails", async () => {
    const profileStore = new InMemoryGatewayPlayerProfileStore();
    profileStore.getMany = async () => { throw new Error("profile db locked"); };
    const rows = [{ id: opaquePlayerId, name: opaquePlayerId, isAi: false, gold: 7 }];
    const simulationClient = { getAdminPlayers: async () => rows } as unknown as ReturnType<typeof createSimulationClient>;

    const players = await buildGatewayHttpRoutesDeps(Fastify(), buildMinimalCtx({ profileStore, simulationClient })).getAdminPlayers();

    expect(players).toEqual(rows);
  });

  it("never replaces an AI house name with a stored profile name", async () => {
    const profileStore = new InMemoryGatewayPlayerProfileStore();
    await profileStore.setProfile("ai-1", "Stale Profile Name", "#123456");
    const rows = [{ id: "ai-1", name: "House Brassmoor", isAi: true }];
    const simulationClient = { getAdminPlayers: async () => rows } as unknown as ReturnType<typeof createSimulationClient>;

    const players = await buildGatewayHttpRoutesDeps(Fastify(), buildMinimalCtx({ profileStore, simulationClient })).getAdminPlayers();

    expect(players.map((player) => player.name)).toEqual(["House Brassmoor"]);
  });
});
