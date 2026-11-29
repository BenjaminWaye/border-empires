import { describe, expect, it } from "vitest";
import { expandCrewArmour, expandCrewClaimsFor3D } from "./client-map-3d-expand-crew.js";
import type { PlacedFrontierClaim } from "../client-map-3d-frontier-claim-plates.js";
import type { ClientState } from "../client-state/client-state.js";

const stateWith = (tiles: Array<{ x: number; y: number; ownerId: string; type?: string }>, revision: number, lancet = false) =>
  ({
    me: "me",
    playerCosmetics: new Map(lancet ? [["me", { ancillaries: "ancillaries-lancet-guard" }]] : []),
    tilesRevision: revision,
    tiles: new Map(
      tiles.map((t) => [`${t.x},${t.y}`, { x: t.x, y: t.y, terrain: "LAND", ownerId: t.ownerId, ...(t.type ? { economicStructure: { type: t.type } } : {}) }])
    )
  }) as unknown as Pick<ClientState, "tiles" | "me" | "tilesRevision" | "playerCosmetics">;

describe("expandCrewArmour", () => {
  it("wears the standard armour without a Titanium Weapons Factory", () => {
    expect(expandCrewArmour(stateWith([{ x: 1, y: 1, ownerId: "me", type: "UMBRITE_WEAPONS_FACTORY" }], 1))).toBe("standard");
  });

  it("wears the heavy armour the player's attack soldiers wear once it owns a Titanium Weapons Factory", () => {
    expect(expandCrewArmour(stateWith([{ x: 1, y: 1, ownerId: "me", type: "TITANIUM_WEAPONS_FACTORY" }], 2))).toBe("heavy");
  });

  it("ignores another empire's factory", () => {
    expect(expandCrewArmour(stateWith([{ x: 1, y: 1, ownerId: "rival", type: "TITANIUM_WEAPONS_FACTORY" }], 3))).toBe("standard");
  });

  it("wears the Lancet guard when the player shows it, in titanium plate once it owns a Titanium Weapons Factory", () => {
    expect(expandCrewArmour(stateWith([], 4, true))).toBe("lancet");
    expect(expandCrewArmour(stateWith([{ x: 1, y: 1, ownerId: "me", type: "TITANIUM_WEAPONS_FACTORY" }], 5, true))).toBe("lancetTitan");
  });
});

describe("expandCrewClaimsFor3D", () => {
  const placed = (attack: boolean): PlacedFrontierClaim => ({
    claim: { targetX: 5, targetY: 5, startAt: 0, resolvesAt: 7_500, crew: 2, color: "#0f0", ...(attack ? { attack: true as const } : {}) },
    sceneX: 0, sceneZ: 0, surfaceY: 0, fromSurfaceY: 0
  });

  // Review regression: a claim on undefended frontier already has its company stepping onto the
  // tile in 3D, so adding the crew drew two sets of soldiers on it.
  it("keeps EXPAND crews and drops claims on undefended frontier, whose company is already on the tile", () => {
    expect(expandCrewClaimsFor3D([placed(false), placed(true)]).map((p) => p.claim.attack ?? false)).toEqual([false]);
  });
});
