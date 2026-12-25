import { NEW_PLAYER_AUTO_SETTLE_PREFS, autoSettlePrefsForOutput } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import type { PlayerSubscriptionSnapshot } from "../index.js";
import { applyPlayerMessageToSnapshot } from "./subscription-snapshot-merge.js";

const snapshot = (): PlayerSubscriptionSnapshot => ({
  playerId: "player-1",
  player: {
    id: "player-1",
    gold: 100,
    manpower: 10,
    manpowerCap: 100,
    incomePerMinute: 1,
    strategicResources: { FOOD: 0, TITANIUM: 25, CRYSTAL: 0, UMBRITE: 0 },
    strategicProductionPerMinute: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 },
    developmentProcessLimit: 2,
    activeDevelopmentProcessCount: 0,
    pendingSettlements: [],
    techIds: [],
    domainIds: [],
    mods: { attack: 1, defense: 1, income: 1, vision: 1 },
    modBreakdown: {
      attack: [{ label: "Base", mult: 1 }],
      defense: [{ label: "Base", mult: 1 }],
      income: [{ label: "Base", mult: 1 }],
      vision: [{ label: "Base", mult: 1 }]
    }
  },
  tiles: []
});

// This module replaces two field-by-field-identical copies of the same merge
// (apps/simulation's subscription-snapshot-cache.ts and apps/realtime-
// gateway's subscription-snapshot-sync.ts) that had drifted at least twice
// before being unified -- see docs/player-wire-refactor-plan.md. These
// tests cover every regression either copy
// independently accumulated, now against the single merged implementation.
describe("applyPlayerMessageToSnapshot", () => {
  it("refreshes committed resource supply in the cached reconnect snapshot", () => {
    const agreement = { id: "supply-1", proposerId: "player-1", targetId: "other", proposerGives: { LUXURY_BIOTA: 1 }, targetGives: {}, startedAt: 1, expiresAt: 100, fulfilled: true };
    const updated = applyPlayerMessageToSnapshot(snapshot(), { type: "PLAYER_UPDATE", resourceTradeHoldings: { FOOD: 2 }, resourceTradeAgreements: [agreement] });
    expect(updated.player?.resourceTradeHoldings).toEqual({ FOOD: 2 });
    expect(updated.player?.resourceTradeAgreements).toEqual([agreement]);
    const expired = applyPlayerMessageToSnapshot(updated, { type: "PLAYER_UPDATE", resourceTradeHoldings: { FOOD: 2, LUXURY_BIOTA: 1 }, resourceTradeAgreements: [] });
    expect(expired.player?.resourceTradeAgreements).toEqual([]);
    expect(expired.player?.resourceTradeHoldings?.LUXURY_BIOTA).toBe(1);
  });
  // Resource slots: the client
  // build-affordability gate reads resourceSlots off ClientState, sourced
  // from this cached PlayerSubscriptionSnapshot on reconnect -- a merge gap
  // here would serve stale slot data and reintroduce the exact bug the
  // resourceSlots wire field exists to fix.
  // Regression (playtest run 6): a reconnect's INIT is built from this cached snapshot, so a House knocked out
  // mid-session must not reconnect still marked as holding land.
  it("merges landless from a PLAYER_UPDATE into the cached snapshot", () => {
    const fell = applyPlayerMessageToSnapshot(snapshot(), { type: "PLAYER_UPDATE", landless: true, landlessCause: { fellToPlayerId: "ai-3" } });
    expect(fell.player).toMatchObject({ landless: true, landlessCause: { fellToPlayerId: "ai-3" } });
    const landed = applyPlayerMessageToSnapshot(fell, { type: "PLAYER_UPDATE", landless: false });
    expect(landed.player?.landless).toBe(false);
    expect(landed.player?.landlessCause).toEqual({});
  });

  // A reload is served from this cached snapshot: without the merge the client forgets which House it reveals.
  it("keeps the revealed House current from REVEAL_EMPIRE_UPDATE, and nothing else touches it", () => {
    const revealed = applyPlayerMessageToSnapshot(snapshot(), { type: "REVEAL_EMPIRE_UPDATE", activeTargets: ["ai-3"], revealCapacity: 1 });
    expect(revealed.player?.activeRevealTargets).toEqual(["ai-3"]);
    expect(applyPlayerMessageToSnapshot(revealed, { type: "PLAYER_UPDATE", gold: 5 }).player?.activeRevealTargets).toEqual(["ai-3"]);
    expect(applyPlayerMessageToSnapshot(revealed, { type: "REVEAL_EMPIRE_UPDATE", activeTargets: [] }).player?.activeRevealTargets).toEqual([]);
  });

  it("merges resourceSlots from a PLAYER_UPDATE into the cached snapshot", () => {
    const updated = applyPlayerMessageToSnapshot(snapshot(), {
      type: "PLAYER_UPDATE",
      resourceSlots: {
        supply: { FOOD: 3, TITANIUM: 1, CRYSTAL: 0, UMBRITE: 0 },
        demand: { FOOD: 2, TITANIUM: 1, CRYSTAL: 0, UMBRITE: 0 }
      }
    });

    expect(updated.player?.resourceSlots).toEqual({
      supply: { FOOD: 3, TITANIUM: 1, CRYSTAL: 0, UMBRITE: 0 },
      demand: { FOOD: 2, TITANIUM: 1, CRYSTAL: 0, UMBRITE: 0 }
    });
  });

  it("merges devQueue and waypointQueue from a PLAYER_UPDATE into the cached snapshot", () => {
    // Regression (was missing from the sim's old copy): this cache is what a
    // fast bootstrap/reconnect subscribe serves, and it's reachable even
    // while a player is offline (applyNonTileEventToCache in simulation-
    // service.ts) -- so a waypoint or dev-queue entry pushed via
    // emitPlayerStateUpdate while the player had no live socket was silently
    // dropped on the next reconnect, even though the live in-memory summary
    // still had it. See PR #1633/#1634/#1637.
    const updated = applyPlayerMessageToSnapshot(snapshot(), {
      type: "PLAYER_UPDATE",
      devQueue: [{ tileKey: "1,1", x: 1, y: 1, kind: "BUILD", structureType: "FORT", queuedAt: 1000 }],
      waypointQueue: [
        {
          x: 5,
          y: 5,
          queuedAt: 1000,
          planId: "plan-1",
          plannedAt: 1000,
          cursor: 1,
          steps: [{ origin: { x: 0, y: 0 }, target: { x: 5, y: 5 }, action: "EXPAND" }]
        }
      ]
    });

    expect(updated.player?.devQueue).toEqual([{ tileKey: "1,1", x: 1, y: 1, kind: "BUILD", structureType: "FORT", queuedAt: 1000 }]);
    expect(updated.player?.waypointQueue).toEqual([
      {
        x: 5,
        y: 5,
        queuedAt: 1000,
        planId: "plan-1",
        plannedAt: 1000,
        cursor: 1,
        steps: [{ origin: { x: 0, y: 0 }, target: { x: 5, y: 5 }, action: "EXPAND" }]
      }
    ]);
  });

  it("merges chosenTrickleResource from a PLAYER_UPDATE into the cached snapshot", () => {
    // Regression: was merged by the gateway's old copy but dropped by the
    // sim's -- same drift class as devQueue/waypointQueue, opposite side.
    const updated = applyPlayerMessageToSnapshot(snapshot(), {
      type: "PLAYER_UPDATE",
      chosenTrickleResource: "TITANIUM"
    });

    expect(updated.player?.chosenTrickleResource).toBe("TITANIUM");
  });

  it("merges autoSettle prefs from a PLAYER_UPDATE and ignores a malformed value", () => {
    const prefs = { ...NEW_PLAYER_AUTO_SETTLE_PREFS, answered: true, towns: true, PRECURSOR_SALVAGE: true };
    const updated = applyPlayerMessageToSnapshot(snapshot(), { type: "PLAYER_UPDATE", autoSettle: prefs });
    // Cached with the grouped switches older tabs read (autoSettlePrefsForOutput).
    expect(updated.player?.autoSettle).toEqual(autoSettlePrefsForOutput(prefs));
    const untouched = applyPlayerMessageToSnapshot(updated, { type: "PLAYER_UPDATE", autoSettle: { towns: "yes" } });
    expect(untouched.player?.autoSettle).toEqual(autoSettlePrefsForOutput(prefs));
  });

  it("merges economyBreakdown, upkeepPerMinute, and upkeepLastTick from a PLAYER_UPDATE into the cached snapshot", () => {
    // Regression: merged by the sim's old copy but dropped by the gateway's.
    const updated = applyPlayerMessageToSnapshot(snapshot(), {
      type: "PLAYER_UPDATE",
      economyBreakdown: { base: 10 },
      upkeepPerMinute: { food: 1, titanium: 0, umbrite: 0, crystal: 0, gold: 0 },
      upkeepLastTick: { food: 1 }
    });

    expect(updated.player?.economyBreakdown).toEqual({ base: 10 });
    expect(updated.player?.upkeepPerMinute).toEqual({ food: 1, titanium: 0, umbrite: 0, crystal: 0, gold: 0 });
    expect(updated.player?.upkeepLastTick).toEqual({ food: 1 });
  });

  it("merges eventLog and logisticsThroughputPerMinute from a PLAYER_UPDATE into the cached snapshot", () => {
    // Regression found while writing the exhaustive manifest: emitPlayerStateUpdate
    // (apps/simulation/src/runtime-player-state-update.ts) puts eventLog and
    // logisticsThroughputPerMinute on every PLAYER_UPDATE it sends, but
    // neither old copy of this merge ever handled either field -- same
    // silent-drop shape as devQueue/waypointQueue before it, just never
    // reported because nothing user-visible depended on eventLog surviving a
    // cache-served reconnect until now.
    const updated = applyPlayerMessageToSnapshot(snapshot(), {
      type: "PLAYER_UPDATE",
      eventLog: [{ id: "evt-1", type: "ATTACKED", text: "You were attacked", occurredAt: 1000 }],
      logisticsThroughputPerMinute: 42
    });

    expect(updated.player?.eventLog).toEqual([{ id: "evt-1", type: "ATTACKED", text: "You were attacked", occurredAt: 1000 }]);
    expect(updated.player?.logisticsThroughputPerMinute).toBe(42);
  });

  it("merges seasonWinner from a GLOBAL_STATUS_UPDATE into the cached snapshot", () => {
    const seasonWinner = {
      playerId: "player-1",
      playerName: "Player One",
      crownedAt: 1000,
      objectiveId: "ECONOMIC_HEGEMONY",
      objectiveName: "Economic Hegemony"
    };
    const updated = applyPlayerMessageToSnapshot(snapshot(), {
      type: "GLOBAL_STATUS_UPDATE",
      seasonWinner
    });

    expect(updated.worldStatus?.seasonWinner).toEqual(seasonWinner);
  });

  it("keeps progression modifiers in cached snapshots after tech updates", () => {
    const updated = applyPlayerMessageToSnapshot(snapshot(), {
      type: "TECH_UPDATE",
      gold: 75,
      techIds: ["tribal-warfare"],
      mods: { attack: 1.05, defense: 1.05, income: 1, vision: 1 },
      modBreakdown: {
        attack: [{ label: "Base", mult: 1 }, { label: "Warbands", mult: 1.05 }],
        defense: [{ label: "Base", mult: 1 }, { label: "Warbands", mult: 1.05 }],
        income: [{ label: "Base", mult: 1 }],
        vision: [{ label: "Base", mult: 1 }]
      }
    });

    expect(updated.player?.gold).toBe(75);
    expect(updated.player?.techIds).toEqual(["tribal-warfare"]);
    expect(updated.player?.mods?.attack).toBe(1.05);
    expect(updated.player?.modBreakdown?.attack).toContainEqual({ label: "Warbands", mult: 1.05 });
  });

  it("does not merge a queue field pushed via TECH_UPDATE (out of scope for that event)", () => {
    // devQueue/waypointQueue only ever arrive on PLAYER_UPDATE; confirms the
    // TECH_UPDATE/DOMAIN_UPDATE branch's narrower field set doesn't
    // accidentally widen to cover everything PLAYER_UPDATE covers.
    const updated = applyPlayerMessageToSnapshot(snapshot(), {
      type: "TECH_UPDATE",
      devQueue: [{ tileKey: "9,9", x: 9, y: 9, kind: "SETTLE", queuedAt: 1 }]
    });

    expect(updated.player?.devQueue).toBeUndefined();
  });

  it("returns the snapshot unchanged for an unrecognized message type", () => {
    const original = snapshot();
    expect(applyPlayerMessageToSnapshot(original, { type: "SOMETHING_ELSE" })).toBe(original);
  });
});

it("retains anonymous relic hints through updates and clears expired survey access", () => {
  const hints = [{ x: 10, y: 12, kind: "RELIC" as const }, { x: 11, y: 12, kind: "RESOURCE" as const, resource: "TITANIUM" as const }];
  const updated = applyPlayerMessageToSnapshot(snapshot(), { type: "PLAYER_UPDATE", relicMapHints: hints });
  expect(updated.player?.relicMapHints).toEqual(hints);
  const cleared = applyPlayerMessageToSnapshot(updated, { type: "PLAYER_UPDATE", relicMapHints: [] });
  expect(cleared.player?.relicMapHints).toEqual([]);
});

it("keeps projected manpower batches current in cached reconnect snapshots", () => {
  const updated = applyPlayerMessageToSnapshot(snapshot(), { type: "PLAYER_UPDATE", nextManpowerBatchAmount: 1 });
  expect(updated.player?.nextManpowerBatchAmount).toBe(1);
  expect(applyPlayerMessageToSnapshot(updated, { type: "PLAYER_UPDATE", nextManpowerBatchAmount: 0 }).player?.nextManpowerBatchAmount).toBe(0);
});

it("preserves AFC delivery recovery through both live updates and domain events", () => {
  const afcRecovery = { globalLosses: 10, requiredSince: 1000, pending: { x: 10, y: 10, cost: 110, arrivesAt: 61000, commandId: "order" } };
  const live = applyPlayerMessageToSnapshot(snapshot(), { type: "PLAYER_UPDATE", afcRecovery });
  expect(live.player?.afcRecovery).toEqual(afcRecovery);
  const cancelled = { globalLosses: 11, requiredSince: 2000, cancellation: "Landing site lost" };
  const updated = applyPlayerMessageToSnapshot(live, { type: "DOMAIN_UPDATE", afcRecovery: cancelled, gold: 100 });
  expect(updated.player?.afcRecovery).toEqual(cancelled);
  expect(updated.player?.afcRecovery?.pending).toBeUndefined();
});
