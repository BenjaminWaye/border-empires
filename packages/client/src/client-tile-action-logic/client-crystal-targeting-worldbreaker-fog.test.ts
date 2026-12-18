import { describe, expect, it } from "vitest";

import { createInitialState } from "../client-state/client-state.js";
import { computeCrystalTargets } from "./client-crystal-targeting.js";
import type { Tile } from "../client-types.js";

// Worldbreaker Shot into fog (owner ask 2026-12-18): a fogged enemy tile keeps
// its last-known state and is a valid target (the server then gives the shooter
// a look at it). Unexplored tiles never reach state.tiles. Every other crystal
// ability still needs live sight.

const keyFor = (x: number, y: number): string => `${x},${y}`;

const setup = () => {
  const state = createInitialState();
  state.me = "me";
  const engine = {
    x: 0, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
    economicStructure: { ownerId: "me", type: "SOVEREIGN_SIEGE_ENGINE", status: "active" }
  } as Tile;
  const fogged = { x: 20, y: 20, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED", resource: "GEMS", fogged: true } as Tile;
  state.tiles.set(keyFor(0, 0), engine);
  state.tiles.set(keyFor(20, 20), fogged);
  const deps = {
    keyFor,
    terrainAt: () => "LAND" as const,
    wrapX: (x: number) => x,
    wrapY: (y: number) => y,
    isTileOwnedByAlly: () => false,
    hostileObservatoryProtectingTile: () => undefined,
    activeTruceWithPlayer: () => undefined,
    selectedTile: () => engine
  };
  return { state, deps };
};

describe("crystal targeting in fog", () => {
  it("lets the Worldbreaker Shot target a fogged enemy tile", () => {
    const { state, deps } = setup();
    const { validTargets, originByTarget } = computeCrystalTargets(state, "sovereign_siege_engine_strike", deps as never);
    expect(validTargets.has("20,20")).toBe(true);
    expect(originByTarget.get("20,20")).toBe("0,0");
  });

  it("keeps other crystal abilities to visible tiles", () => {
    const { state, deps } = setup();
    expect(computeCrystalTargets(state, "siphon", deps as never).validTargets.has("20,20")).toBe(false);
  });
});
