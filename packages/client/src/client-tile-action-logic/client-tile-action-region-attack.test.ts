import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { regionAttackAction } from "./client-tile-action-region-attack.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

const setup = () => {
  const state = createInitialState();
  state.me = "me";
  const tile = { x: 1, y: 0, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" } as Tile;
  state.tiles.set("1,0", tile);
  state.tiles.set("2,0", { x: 2, y: 0, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" } as Tile);
  const row = (enabled = true) => regionAttackAction(state, tile, ["1,0", "2,0"], { enabled, reason: "No bordering origin tile or linked dock", cost: undefined }, { keyFor, pickOriginForTarget: () => undefined });
  return { state, row };
};

describe("Attack Connected Region row", () => {
  it("is left to the Launch Attack sheet's switch on a settled tile that sheet opens for", () => {
    expect(setup().row().inAttackSheet).toBe(true);
  });

  // Review of #3231: with an attack already heading to the tapped tile, Launch Attack is "Attack En Route"
  // (no sheet), so hiding this row left no way to attack the rest of the region from the bar.
  it("stays on the bar while an own attack is already heading to the tapped tile, or Launch Attack is greyed", () => {
    const { state, row } = setup();
    expect(row(false).inAttackSheet).toBeUndefined();
    state.deferredAttackByCommand.set("c1", { toX: 1, toY: 0 } as never);
    expect(row().inAttackSheet).toBeUndefined();
  });
});
