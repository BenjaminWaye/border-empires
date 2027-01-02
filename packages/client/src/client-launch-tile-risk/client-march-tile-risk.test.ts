import { describe, expect, it } from "vitest";
import { marchSheetNote } from "../client-arrow-gesture-confirm-sheet.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { MARCH_LAUNCH_TILE_RISK } from "./client-launch-tile-risk.js";
import { marchLaunchTileRisk } from "./client-march-tile-risk.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const mine = (x: number, y: number, extra: Partial<Tile> = {}): Tile => ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra });
const depot = { economicStructure: { ownerId: "me", type: "ANCILLARY_DEPOT", status: "active" } } as Partial<Tile>;
const stateWith = (...tiles: Tile[]) => {
  const state = createInitialState();
  state.me = "me";
  for (const tile of tiles) state.tiles.set(keyFor(tile.x, tile.y), tile);
  return state;
};
const target: Tile = { x: 604, y: 130, terrain: "LAND", ownerId: "ai-3", ownershipState: "SETTLED" };

// Regression (fix check 2026-12-24): a march's fight was beaten back and took the player's Ancillary Depot; the sheet
// had only said "the tile it launched from".
describe("what a march could lose", () => {
  it("names the building next to the fight on the march sheet", () => {
    const state = stateWith(target, mine(603, 130, depot), mine(600, 130));
    const note = marchSheetNote(state, { x: 600, y: 130 }, target, keyFor, 0, 0.6, [{ x: 604, y: 130 }]);
    expect(note).toContain(MARCH_LAUNCH_TILE_RISK);
    expect(note).toContain("Could lose Ancillary Depot (603, 130)");
  });

  it("puts a town first and counts the rest", () => {
    const state = stateWith(target, mine(603, 130, depot), mine(603, 131, { town: { name: "Varn" } } as Partial<Tile>));
    expect(marchLaunchTileRisk(state, [target], keyFor)).toContain("Could lose Varn (603, 131) and 1 more");
  });

  // Owner 2026-12-27: regiments left on a flag hold its tile.
  it("leaves out a building under a flag that holds regiments", () => {
    const flag = { muster: { ownerId: "me", amount: 100, mode: "MARCH", updatedAt: 0, regiments: [{ id: "a", homeX: 0, homeY: 0, size: 100 }] } } as Partial<Tile>;
    expect(marchLaunchTileRisk(stateWith(target, mine(603, 130, { ...depot, ...flag })), [target], keyFor)).toBe(MARCH_LAUNCH_TILE_RISK);
  });

  it("names nothing on bare land, away from the fight, or under a working fort", () => {
    const forted = { ...depot, fort: { ownerId: "me", status: "active" } } as Partial<Tile>;
    const state = stateWith(target, mine(603, 129), mine(601, 130, depot), mine(603, 130, forted));
    expect(marchLaunchTileRisk(state, [target], keyFor)).toBe(MARCH_LAUNCH_TILE_RISK);
  });
});
