import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import {
  FORT_TIER_LADDER,
  SIEGE_TIER_LADDER,
  structureBuildGoldCost,
  structureBuildManpowerCost,
  structureCostDefinition,
  type BuildableStructureType
} from "@border-empires/shared";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import { describe, expect, it } from "vitest";
import { completeStructureBuild } from "./runtime-structure-command-handlers.js";
import type { RuntimeStructureCommandContext } from "./runtime-structure-command-handlers.js";
import {
  cancelActiveOutpostAttackLocks,
  completeStructureRemoval,
  handleCancelFortBuildCommand,
  handleCancelSiegeBatteryBuildCommand,
  handleCancelStructureBuildCommand,
  handleSetMusterCommand
} from "./runtime-structure-lifecycle-command-handlers.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import { CombatLockIndex } from "./combat-lock-index/combat-lock-index.js";
import type { LockRecord } from "./runtime-types.js";

const PLAYER_ID = "player-1";

function makePlayer(overrides: Partial<DomainPlayer> = {}): DomainPlayer {
  return {
    id: PLAYER_ID,
    isAi: false,
    points: 0,
    manpower: 0,
    techIds: new Set(),
    allies: new Set(),
    ...overrides
  };
}

function makeTile(overrides: Partial<DomainTileState> = {}): DomainTileState {
  return {
    x: 5,
    y: 5,
    terrain: "LAND",
    ownerId: PLAYER_ID,
    ownershipState: "SETTLED",
    ...overrides
  };
}

function makeCommand(overrides: Partial<CommandEnvelope> = {}): CommandEnvelope {
  return {
    commandId: "cmd-1",
    playerId: PLAYER_ID,
    type: "CANCEL_STRUCTURE_BUILD",
    payloadJson: JSON.stringify({ x: 5, y: 5 }),
    ...overrides
  } as CommandEnvelope;
}

/** Builds a fake RuntimeStructureCommandContext backed by plain Maps so the cancel
 * handlers can be exercised without spinning up a full Runtime instance. */
function createContext(player: DomainPlayer, tile: DomainTileState) {
  const players = new Map<string, DomainPlayer>([[player.id, player]]);
  const tiles = new Map<string, DomainTileState>([[simulationTileKey(tile.x, tile.y), tile]]);
  const events: SimulationEvent[] = [];
  const scheduled: Array<{ delayMs: number; task: () => void }> = [];
  const ownedStructureCounts = new Map<string, Map<BuildableStructureType, number>>();
  let playerStateUpdates = 0;
  const reachFlushCauses: string[] = [];
  const personalImpacts: unknown[] = [];

  const context: RuntimeStructureCommandContext = {
    players,
    tiles,
    musterTilesByOwner: new Map(),
    locksByTile: new CombatLockIndex(),
    locksByCommandId: new Map(),
    now: () => 0,
    emitEvent: (event) => {
      events.push(event);
    },
    emitPlayerStateUpdate: () => {
      playerStateUpdates += 1;
    },
    scheduleAfter: (delayMs, callback) => {
      scheduled.push({ delayMs, task: callback });
    },
    applyManpowerRegen: () => {},
    playerManpowerCap: () => 100_000,
    rejectIfNoDevelopmentSlot: () => false,
    strategicResourceAmount: (p, resource) => p.strategicResources?.[resource] ?? 0,
    spendStrategicResource: (p, resource, amount) => {
      const current = p.strategicResources?.[resource] ?? 0;
      if (current < amount) return false;
      p.strategicResources = { ...(p.strategicResources ?? {}), [resource]: current - amount };
      return true;
    },
    ownedStructureCountForPlayer: (playerId, structureType) => ownedStructureCounts.get(playerId)?.get(structureType) ?? 0,
    reachBorderOwnerAt: () => PLAYER_ID,
    supportedTownKeysForTile: () => [],
    supportedDockKeysForTile: () => [],
    economicStructureForSupportedTown: () => undefined,
    firstAvailableTownSupportTile: () => undefined,
    assignedTownKeyForSupportTile: () => undefined,
    replaceTileState: (tileKey, next) => {
      tiles.set(tileKey, next);
    },
    tileDeltaFromState: (t) => ({ x: t.x, y: t.y, ownerId: t.ownerId, ownershipState: t.ownershipState }),
    completeStructureBuild: (targetKey, ownerId, structureType, commandId) =>
      completeStructureBuild(context, targetKey, ownerId, structureType, commandId),
    completeStructureRemoval: (targetKey, ownerId, commandId) => completeStructureRemoval(context, targetKey, ownerId, commandId),
    flushReachUpdates: (causeCommandId) => {
      reachFlushCauses.push(causeCommandId);
    },
    recordPersonalImpact: (impact) => { personalImpacts.push(impact); }
  };

  return {
    context,
    tiles,
    events,
    scheduled,
    ownedStructureCounts,
    playerStateUpdateCount: () => playerStateUpdates,
    reachFlushCauses,
    personalImpacts
  };
}

describe("handleCancelFortBuildCommand refunds", () => {
  it("refunds the exact FORT tier gold and manpower on cancel (TITANIUM is a retired stockpile key -- never spent, so never refunded, per Step 5 item 3)", () => {
    const player = makePlayer({ points: 100, manpower: 50 });
    const tile = makeTile({ fort: { ownerId: PLAYER_ID, status: "under_construction", variant: "FORT", completesAt: 5_000 } });
    const { context, tiles, playerStateUpdateCount } = createContext(player, tile);

    handleCancelFortBuildCommand(context, makeCommand({ type: "CANCEL_FORT_BUILD" }));

    const tier = FORT_TIER_LADDER.FORT;
    expect(player.points).toBe(100 + tier.gold);
    expect(player.manpower).toBe(50 + tier.manpower);
    expect(player.strategicResources?.TITANIUM).toBeUndefined();
    expect(tiles.get(simulationTileKey(5, 5))?.fort).toBeUndefined();
    expect(playerStateUpdateCount()).toBe(1);
  });

  it("refunds the upgraded tier's gold/manpower (not the base tier) when cancelling an TITANIUM_BASTION build, still no TITANIUM refund", () => {
    const player = makePlayer({ points: 0, manpower: 0 });
    const tile = makeTile({ fort: { ownerId: PLAYER_ID, status: "under_construction", variant: "TITANIUM_BASTION", completesAt: 5_000 } });
    const { context } = createContext(player, tile);

    handleCancelFortBuildCommand(context, makeCommand({ type: "CANCEL_FORT_BUILD" }));

    const tier = FORT_TIER_LADDER.TITANIUM_BASTION;
    expect(player.points).toBe(tier.gold);
    expect(player.manpower).toBe(tier.manpower);
    expect(player.strategicResources?.TITANIUM).toBeUndefined();
  });

  it("does not refund when there is no fort under construction", () => {
    const player = makePlayer({ points: 10, manpower: 10 });
    const tile = makeTile();
    const { context, events } = createContext(player, tile);

    handleCancelFortBuildCommand(context, makeCommand({ type: "CANCEL_FORT_BUILD" }));

    expect(player.points).toBe(10);
    expect(player.manpower).toBe(10);
    expect(events.some((event) => event.eventType === "COMMAND_REJECTED")).toBe(true);
  });
});

describe("handleCancelSiegeBatteryBuildCommand refunds", () => {
  it("refunds gold and manpower for the stored siege tier (UMBRITE/TITANIUM are retired stockpile keys -- never spent, per Step 5 item 3)", () => {
    const player = makePlayer({ points: 20, manpower: 5 });
    const tile = makeTile({
      siegeBattery: { ownerId: PLAYER_ID, status: "under_construction", variant: "SIEGE_TOWER", completesAt: 5_000 }
    });
    const { context, tiles } = createContext(player, tile);

    handleCancelSiegeBatteryBuildCommand(context, makeCommand({ type: "CANCEL_SIEGE_BATTERY_BUILD" }));

    const tier = SIEGE_TIER_LADDER.SIEGE_TOWER;
    expect(player.points).toBe(20 + tier.gold);
    expect(player.manpower).toBe(5 + tier.manpower);
    expect(player.strategicResources?.UMBRITE).toBeUndefined();
    expect(player.strategicResources?.TITANIUM).toBeUndefined();
    expect(tiles.get(simulationTileKey(5, 5))?.siegeBattery).toBeUndefined();
  });
});

describe("handleCancelStructureBuildCommand refunds", () => {
  it("refunds gold (accounting for the owned-count index already including this build) and manpower for an economic structure; FOOD is a retired stockpile key, never refunded (Step 5 item 3)", () => {
    const player = makePlayer({ points: 500, manpower: 0 });
    const tile = makeTile({
      economicStructure: { ownerId: PLAYER_ID, type: "INCUBATION_ENGINE", status: "under_construction", completesAt: 5_000 }
    });
    const { context, ownedStructureCounts, tiles } = createContext(player, tile);
    // The owned-structure index bumps as soon as construction starts, so by cancel
    // time it already counts this under-construction structure. Simulate a player who
    // already has one completed INCUBATION_ENGINE plus this second (cancelled) one: index reads 2.
    ownedStructureCounts.set(PLAYER_ID, new Map([["INCUBATION_ENGINE", 2]]));

    handleCancelStructureBuildCommand(context, makeCommand());

    const expectedGold = structureBuildGoldCost("INCUBATION_ENGINE", 1); // existingCount - 1
    const expectedManpower = structureBuildManpowerCost("INCUBATION_ENGINE");
    const costDef = structureCostDefinition("INCUBATION_ENGINE");
    expect(costDef.resourceCost?.resource).toBe("FOOD"); // sanity: INCUBATION_ENGINE's only cost key is a retired one
    expect(player.points).toBe(500 + expectedGold);
    expect(player.manpower).toBe(expectedManpower);
    expect(player.strategicResources?.FOOD).toBeUndefined();
    expect(tiles.get(simulationTileKey(5, 5))?.economicStructure).toBeUndefined();
  });

  it("refunds an OBSERVATORY build's gold/manpower cost on cancel; CRYSTAL is a retired stockpile key, never refunded (Step 5 item 3)", () => {
    const player = makePlayer({ points: 800, manpower: 0 });
    const tile = makeTile({ observatory: { ownerId: PLAYER_ID, status: "under_construction", completesAt: 5_000 } });
    const { context } = createContext(player, tile);

    handleCancelStructureBuildCommand(context, makeCommand());

    expect(player.points).toBe(800 + structureBuildGoldCost("OBSERVATORY", 0));
    expect(player.strategicResources?.CRYSTAL).toBeUndefined();
  });

  it("does NOT refund when cancelling a structure removal in progress (removal was never paid for)", () => {
    const player = makePlayer({ points: 30, manpower: 0 });
    const tile = makeTile({
      economicStructure: {
        ownerId: PLAYER_ID,
        type: "MANUFACTORY",
        status: "removing",
        previousStatus: "active",
        startedAt: 2_000,
        completesAt: 5_000
      }
    });
    const { context, tiles } = createContext(player, tile);

    handleCancelStructureBuildCommand(context, makeCommand());

    expect(player.points).toBe(30);
    expect(player.manpower).toBe(0);
    const restored = tiles.get(simulationTileKey(5, 5))?.economicStructure;
    expect(restored?.status).toBe("active");
    expect(restored?.previousStatus).toBeUndefined();
    // The removal's construction window must not outlive the cancelled removal.
    expect(restored?.startedAt).toBeUndefined();
    expect(restored?.completesAt).toBeUndefined();
  });

  it("leaves a stale scheduleAfter build-completion callback as a safe no-op after cancel", () => {
    const player = makePlayer({ points: 500, manpower: 0 });
    const tile = makeTile({
      economicStructure: { ownerId: PLAYER_ID, type: "INCUBATION_ENGINE", status: "under_construction", completesAt: 5_000 }
    });
    const { context, tiles } = createContext(player, tile);

    // Simulate the original build having scheduled its completion callback, exactly
    // as handleBuildStructureCommand does via context.scheduleAfter(...).
    const staleCompletion = () => context.completeStructureBuild(simulationTileKey(5, 5), PLAYER_ID, "INCUBATION_ENGINE", "build-cmd-1");

    handleCancelStructureBuildCommand(context, makeCommand());
    const goldAfterCancel = player.points;

    // The stale timer firing after cancellation must not resurrect the structure or
    // apply a second refund/charge.
    expect(() => staleCompletion()).not.toThrow();
    expect(tiles.get(simulationTileKey(5, 5))?.economicStructure).toBeUndefined();
    expect(player.points).toBe(goldAfterCancel);
  });
});

describe("handleSetMusterCommand self-heals musterTilesByOwner", () => {
  // tickMuster/tickWatchedMusterTiles (runtime-muster-tick.ts) iterate
  // musterTilesByOwner, not context.tiles -- a muster flag missing from that
  // index is invisible to both ticks no matter how much manpower or headroom
  // it has, which reads to a player as the flag being permanently frozen.
  // The index is normally maintained by replaceTileState's ownerId-diff logic
  // (refreshRuntimeTileIndexesForChange), but SET_MUSTER must not depend on
  // that alone -- this test's fake replaceTileState (like production code
  // paths that could fall out of sync, e.g. a snapshot-hydration gap) does
  // NOT maintain the index, so this only passes if handleSetMusterCommand
  // enforces membership itself.
  it("adds the tile to musterTilesByOwner even when replaceTileState doesn't index it", () => {
    const player = makePlayer({ points: 0, manpower: 100 });
    const tile = makeTile();
    const { context, tiles } = createContext(player, tile);
    const targetKey = simulationTileKey(5, 5);

    expect(context.musterTilesByOwner.get(PLAYER_ID)?.has(targetKey)).toBeFalsy();

    handleSetMusterCommand(
      context,
      makeCommand({ type: "SET_MUSTER", payloadJson: JSON.stringify({ x: 5, y: 5, mode: "HOLD" }) })
    );

    expect(context.musterTilesByOwner.get(PLAYER_ID)?.has(targetKey)).toBe(true);
    expect(tiles.get(targetKey)?.muster).toMatchObject({ ownerId: PLAYER_ID, mode: "HOLD" });
  });

  it("re-indexes an already-mustering flag whose index entry had drifted away", () => {
    const player = makePlayer({ points: 0, manpower: 100 });
    const tile = makeTile({ muster: { ownerId: PLAYER_ID, amount: 50, mode: "HOLD", setAt: 0, updatedAt: 0 } });
    const { context, tiles } = createContext(player, tile);
    const targetKey = simulationTileKey(5, 5);
    // The tile already carries a muster flag for PLAYER_ID (ownerId
    // unchanged by this command), but musterTilesByOwner has no entry for
    // it -- the drift scenario this fix guards against. This is a stricter
    // check than the "brand-new muster" test above: because ownerId isn't
    // changing here, refreshMusterIndexForTile's own ownerId-diff logic
    // would see prevOwnerId === nextOwnerId and never re-add the tile, so
    // this only passes if handleSetMusterCommand indexes unconditionally
    // rather than only on the new-muster path.
    expect(context.musterTilesByOwner.get(PLAYER_ID)?.has(targetKey)).toBeFalsy();

    handleSetMusterCommand(
      context,
      makeCommand({ type: "SET_MUSTER", payloadJson: JSON.stringify({ x: 5, y: 5, mode: "ADVANCE" }) })
    );

    expect(context.musterTilesByOwner.get(PLAYER_ID)?.has(targetKey)).toBe(true);
    // Confirms this took the "existing muster" branch (amount preserved,
    // not reset to 0 as a fresh muster would be).
    expect(tiles.get(targetKey)?.muster).toMatchObject({ ownerId: PLAYER_ID, mode: "ADVANCE", amount: 50 });
  });

  // Hunt Planetary Defense was removed with Planetary Defense camps: a hunt
  // order from an older client is a plain ADVANCE, and re-ordering a flag saved
  // mid-hunt drops the old order.
  it("treats a hunt order from an older client as a plain ADVANCE", () => {
    const player = makePlayer({ points: 0, manpower: 100 });
    const hunting = { ownerId: PLAYER_ID, amount: 50, mode: "ADVANCE" as const, hunt: true, clearing: true, setAt: 0, updatedAt: 0 };
    const { context, tiles } = createContext(player, makeTile({ muster: hunting }));
    handleSetMusterCommand(context, makeCommand({ type: "SET_MUSTER", payloadJson: JSON.stringify({ x: 5, y: 5, mode: "ADVANCE", hunt: true }) }));
    const muster = tiles.get(simulationTileKey(5, 5))?.muster;
    expect(muster).toMatchObject({ mode: "ADVANCE" });
    expect(muster?.hunt).toBeUndefined();
  });

});

// docs/replenishment-update-plan.md D6: SET_MUSTER's optional commitManpower
// field, threaded into MusterState so the flag's own auto-fire (maybeAdvanceFire/
// maybeMarchFire) can carry it into whatever ATTACK it eventually sends.
describe("handleSetMusterCommand commitManpower", () => {
  it("persists an explicit commitManpower onto the flag", () => {
    const player = makePlayer({ points: 0, manpower: 200 });
    const tile = makeTile();
    const { context, tiles } = createContext(player, tile);

    handleSetMusterCommand(
      context,
      makeCommand({ type: "SET_MUSTER", payloadJson: JSON.stringify({ x: 5, y: 5, mode: "HOLD", commitManpower: 150 }) })
    );

    expect(tiles.get(simulationTileKey(5, 5))?.muster?.commitManpower).toBe(150);
  });

  it("keeps the previously set commitManpower when a later SET_MUSTER omits it", () => {
    const player = makePlayer({ points: 0, manpower: 200 });
    const tile = makeTile({ muster: { ownerId: PLAYER_ID, amount: 50, mode: "HOLD", setAt: 0, updatedAt: 0, commitManpower: 150 } });
    const { context, tiles } = createContext(player, tile);
    tiles.set(simulationTileKey(6, 5), makeTile({ x: 6, y: 5, ownerId: undefined, ownershipState: "FRONTIER" }));

    // Re-arming MARCH with a new target shouldn't silently reset the
    // player's chosen commitment.
    handleSetMusterCommand(
      context,
      makeCommand({ type: "SET_MUSTER", payloadJson: JSON.stringify({ x: 5, y: 5, mode: "MARCH", targetX: 6, targetY: 5 }) })
    );

    expect(tiles.get(simulationTileKey(5, 5))?.muster).toMatchObject({ mode: "MARCH", targetX: 6, targetY: 5, commitManpower: 150 });
  });

  it("overwrites an existing commitManpower with a new explicit value", () => {
    const player = makePlayer({ points: 0, manpower: 200 });
    const tile = makeTile({ muster: { ownerId: PLAYER_ID, amount: 50, mode: "HOLD", setAt: 0, updatedAt: 0, commitManpower: 150 } });
    const { context, tiles } = createContext(player, tile);

    handleSetMusterCommand(
      context,
      makeCommand({ type: "SET_MUSTER", payloadJson: JSON.stringify({ x: 5, y: 5, mode: "HOLD", commitManpower: 300 }) })
    );

    expect(tiles.get(simulationTileKey(5, 5))?.muster?.commitManpower).toBe(300);
  });
});

describe("completion handlers flush reach updates", () => {
  // Regression: a Relay Beacon (or any structure whose completion activates/
  // deactivates a reach anchor) finishes via a scheduleAfter timer callback,
  // not via queueCommandForProcessing's normal command-dispatch path -- the
  // only place that used to flush REACH_UPDATE to clients. Without an
  // explicit flush inside the completion handler itself, the border
  // expansion sat dirty and only reached the client whenever some unrelated
  // command happened to be processed afterward, which read to players as
  // random "lag" before their border updated.
  it("completeStructureBuild flushes reach updates for its own commandId, not just a later unrelated command", () => {
    const player = makePlayer({ points: 500, manpower: 0 });
    const tile = makeTile({
      economicStructure: { ownerId: PLAYER_ID, type: "RELAY_BEACON", status: "under_construction", completesAt: 5_000 }
    });
    const { context, reachFlushCauses } = createContext(player, tile);

    completeStructureBuild(context, simulationTileKey(5, 5), PLAYER_ID, "RELAY_BEACON", "build-cmd-1");

    expect(reachFlushCauses).toEqual(["reach-update:build-cmd-1"]);
  });

  it("records one exact completion impact and never duplicates it when a stale callback re-fires", () => {
    const player = makePlayer({ points: 500 });
    const tile = makeTile({ economicStructure: { ownerId: PLAYER_ID, type: "MANUFACTORY", status: "under_construction", completesAt: 5_000 } });
    const { context, personalImpacts } = createContext(player, tile);

    completeStructureBuild(context, simulationTileKey(5, 5), PLAYER_ID, "MANUFACTORY", "build-impact");
    completeStructureBuild(context, simulationTileKey(5, 5), PLAYER_ID, "MANUFACTORY", "build-impact");

    expect(personalImpacts).toEqual([expect.objectContaining({ kind: "BUILDING_COMPLETED", playerId: PLAYER_ID, structureType: "MANUFACTORY", instantGold: 10 })]);
  });

  // Regression (playtest run 6, 2026-12-02): a finished Manufactory never re-sent the town it supports, so
  // the town screen's coin/day stayed stale until a focus change rewrote the town tile.
  it("completeStructureBuild re-sends the towns the structure supports", () => {
    const player = makePlayer({ points: 500 });
    const tile = makeTile({ economicStructure: { ownerId: PLAYER_ID, type: "MANUFACTORY", status: "under_construction", completesAt: 5_000 } });
    const { context, events } = createContext(player, tile);
    const town = { ...makeTile({}), x: 6, y: 5, town: { populationTier: "TOWN" } } as DomainTileState;
    context.tiles.set(simulationTileKey(6, 5), town);
    context.supportedTownKeysForTile = () => [simulationTileKey(6, 5)];

    completeStructureBuild(context, simulationTileKey(5, 5), PLAYER_ID, "MANUFACTORY", "build-town");

    const batch = events.find((event) => event.eventType === "TILE_DELTA_BATCH");
    expect(batch && "tileDeltas" in batch ? batch.tileDeltas.map((delta) => `${delta.x},${delta.y}`) : []).toEqual(["5,5", "6,5"]);
  });

  it("completeStructureBuild re-sends every owned town when a runtime summary is there (network structures move far towns)", () => {
    const player = makePlayer({ points: 500 });
    const tile = makeTile({ economicStructure: { ownerId: PLAYER_ID, type: "MANUFACTORY", status: "under_construction", completesAt: 5_000 } });
    const { context, events } = createContext(player, tile);
    for (const x of [6, 30]) context.tiles.set(simulationTileKey(x, 5), { ...makeTile({}), x, y: 5, town: { populationTier: "TOWN" } } as DomainTileState);
    context.summaryForPlayer = () => ({ ownedTownTierByTile: new Map([[simulationTileKey(6, 5), "TOWN"], [simulationTileKey(30, 5), "TOWN"]]) }) as unknown as ReturnType<NonNullable<typeof context.summaryForPlayer>>;

    completeStructureBuild(context, simulationTileKey(5, 5), PLAYER_ID, "MANUFACTORY", "build-net");

    const batch = events.find((event) => event.eventType === "TILE_DELTA_BATCH");
    expect(batch && "tileDeltas" in batch ? batch.tileDeltas.map((delta) => `${delta.x},${delta.y}`) : []).toEqual(["5,5", "6,5", "30,5"]);
  });

  it("completeStructureRemoval flushes reach updates for its own commandId", () => {
    const player = makePlayer({ points: 0, manpower: 0 });
    const tile = makeTile({
      economicStructure: { ownerId: PLAYER_ID, type: "RELAY_BEACON", status: "removing", completesAt: 5_000 }
    });
    const { context, reachFlushCauses } = createContext(player, tile);

    completeStructureRemoval(context, simulationTileKey(5, 5), PLAYER_ID, "remove-cmd-1");

    expect(reachFlushCauses).toEqual(["reach-update:remove-cmd-1"]);
  });
});

describe("cancelActiveOutpostAttackLocks", () => {
  const lockFrom = (commandId: string, playerId: string, targetX: number): LockRecord => ({
    commandId, playerId, actionType: "ATTACK", manpowerCost: 0,
    originX: 5, originY: 5, targetX, targetY: 6,
    originKey: simulationTileKey(5, 5), targetKey: simulationTileKey(targetX, 6),
    resolvesAt: 30_000, source: "player"
  });

  it("cancels every one of the player's attacks launched from the origin and leaves other players' alone", () => {
    const { context } = createContext(makePlayer(), makeTile());
    const mine = [lockFrom("a", PLAYER_ID, 4), lockFrom("b", PLAYER_ID, 6)];
    const theirs = lockFrom("c", "player-2", 5);
    for (const lock of [...mine, theirs]) {
      context.locksByTile.addLock(lock);
      context.locksByCommandId.set(lock.commandId, lock);
    }

    expect(cancelActiveOutpostAttackLocks(context, PLAYER_ID, simulationTileKey(5, 5)).sort()).toEqual(["a", "b"]);
    expect([...context.locksByTile.values()].map((lock) => lock.commandId)).toEqual(["c"]);
    expect([...context.locksByCommandId.keys()]).toEqual(["c"]);
  });
});
