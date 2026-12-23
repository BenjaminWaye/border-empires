import { describe, expect, it } from "vitest";

import type { RecoveredSimulationState } from "../event-recovery/event-recovery.js";
import { mapTile } from "../runtime-snapshot-sections.js";
import { createTilesFromInitialState } from "../runtime-hydration.js";
import { stripRetiredTileFields } from "../retired-tile-fields/retired-tile-fields.js";
import { buildWorldgenBaselineIndex, compactSnapshotForStorage, expandSnapshotFromStorage } from "./snapshot-compaction.js";

type RecoveredTile = RecoveredSimulationState["tiles"][number];

const restart = async (baselineTiles: RecoveredTile[], runtimeTiles: RecoveredTile[]): Promise<RecoveredTile[]> => {
  const compact = await compactSnapshotForStorage(
    { initialState: { tiles: runtimeTiles, activeLocks: [] }, commandEvents: [] },
    buildWorldgenBaselineIndex(baselineTiles)
  );
  return expandSnapshotFromStorage(compact, baselineTiles).initialState.tiles;
};

describe("snapshot compaction keeps runtime-mutated tile state across a restart", () => {
  it("keeps an activated waystation activated (regression: every restart re-rolled its reward)", async () => {
    const baseline: RecoveredTile[] = [{ x: 0, y: 0, terrain: "LAND", waystation: { activated: false } }];
    const activated = { activated: true, activatedByPlayerId: "player-1", grantedEffect: "MANPOWER" as const, grantedManpower: 1_000 };
    const [tile] = await restart(baseline, [{ ...baseline[0]!, ownerId: "player-1", ownershipState: "SETTLED", waystation: activated }]);
    expect(tile?.waystation).toEqual(activated);
  });

  // Regression (watchtower removal, 2026-12-23): a v1 snapshot saved while
  // world-generated Watchtower sites existed has `watchtower` in its overlay
  // rows and in the worldgen baseline it expands on. It must still load, keep
  // the rest of the tile, and come out with no watchtower.
  it("loads a snapshot saved with retired watchtower fields and drops the watchtower", async () => {
    const legacyBaselineTile = { x: 0, y: 0, terrain: "LAND" as const, watchtower: { activated: false } };
    const legacyOverlayRow = { x: 0, y: 0, ownerId: "player-1", ownershipState: "FRONTIER", watchtower: { activated: true, activatedByPlayerId: "player-1" } };
    const stored = { formatVersion: 1, tileOverlay: [legacyOverlayRow], activeLocks: [], commandEvents: [] };
    const baseline = stripRetiredTileFields([legacyBaselineTile]).tiles;
    const expanded = expandSnapshotFromStorage(stored, baseline).initialState;
    const tile = createTilesFromInitialState(expanded, new Map(), false).get("0,0");
    expect(tile?.ownerId).toBe("player-1");
    expect(tile?.ownershipState).toBe("FRONTIER");
    expect(tile && "watchtower" in tile).toBe(false);
    // Unstripped baseline (e.g. a v0 snapshot's full tiles): hydration still drops it.
    const unstripped = expandSnapshotFromStorage(stored, [legacyBaselineTile]).initialState;
    expect("watchtower" in (createTilesFromInitialState(unstripped, new Map(), false).get("0,0") ?? {})).toBe(false);
  });

  it("keeps a depleted salvage field depleted (regression: restart regenerated the worldgen resource)", async () => {
    const baseline: RecoveredTile[] = [{ x: 0, y: 0, terrain: "LAND", resource: "PRECURSOR_SALVAGE" }];
    const [tile] = await restart(baseline, [{ x: 0, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" }]);
    expect(tile?.resource).toBeUndefined();
    const [untouched] = await restart(baseline, [{ ...baseline[0]!, ownerId: "player-1", ownershipState: "SETTLED" }]);
    expect(untouched?.resource).toBe("PRECURSOR_SALVAGE");
  });

  it("keeps muster flags and frontier decay timers", async () => {
    const baseline: RecoveredTile[] = [{ x: 0, y: 0, terrain: "LAND" }];
    const muster = { ownerId: "player-1", amount: 250, mode: "HOLD" as const, updatedAt: 1_000 };
    const [tile] = await restart(baseline, [
      { x: 0, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER", muster, frontierDecayAt: 99_000, frontierDecayKind: "OUT_OF_REACH" }
    ]);
    expect(tile?.muster).toEqual(muster);
    expect(tile?.frontierDecayAt).toBe(99_000);
    expect(tile?.frontierDecayKind).toBe("OUT_OF_REACH");
  });

  it("round-trips every field the snapshot writer emits (guards against a new tile field missing from the overlay)", async () => {
    const baseline: RecoveredTile[] = [{ x: 0, y: 0, terrain: "LAND" }];
    // Fully populated runtime tile: mapTile decides which fields a snapshot carries.
    const written = mapTile({
      x: 0,
      y: 0,
      terrain: "LAND",
      ownerId: "player-1",
      ownershipState: "SETTLED",
      frontierDecayAt: 5,
      frontierDecayKind: "ENCIRCLEMENT",
      waystation: { activated: true, activatedByPlayerId: "player-1", grantedEffect: "GOLD", grantedGold: 50 },
      muster: { ownerId: "player-1", amount: 10, mode: "HOLD", updatedAt: 1 }
    });
    const [tile] = await restart(baseline, [written]);
    expect(tile).toEqual(written);
  });
});
