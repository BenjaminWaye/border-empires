import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { combatResolutionAlert } from "../client-alerts/client-alerts.js";
import type { Tile } from "../client-types.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

const deps = {
  playerNameForOwner: () => "Insurgents", prettyToken: (v: string) => v, resourceLabel: (v: string) => v,
  terrainLabel: () => "Grass", terrainAt: () => "LAND" as const, tiles: new Map<string, Tile>(), keyFor: (x: number, y: number) => `${x},${y}`
};
const report = (manpowerDelta: number, ownershipState: "FRONTIER" | "SETTLED") =>
  combatResolutionAlert(
    { attackType: "ATTACK", attackerWon: true, defenderOwnerId: "barbarian-1", target: { x: 4, y: 5 }, manpowerDelta },
    { targetTileBefore: { x: 4, y: 5, terrain: "LAND", ownerId: "barbarian-1", ownershipState } as Tile, originTileBefore: undefined }, deps);

// Six-player playtest 2026-12-31, pt-predator: "I won three fights, not one", when two of the tiles had stood empty.
describe("a report of land nobody held", () => {
  beforeEach(() => applyRegimentsMessage({ type: "REGIMENTS", enabled: true, serverNow: 0, regiments: [] }, 0));
  afterEach(() => resetClientRegiments());

  it("says so, and which regiment paid", () => {
    expect(report(-15, "FRONTIER")).toMatchObject({ title: "Undefended land taken", detail: expect.stringContaining("Nobody held it: your most worn regiment lost 15.") });
  });

  it("leaves real fights, and worlds without regiments, a Victory", () => {
    expect(report(-60, "FRONTIER").title).toBe("Victory");
    expect(report(-15, "SETTLED").title).toBe("Victory");
    resetClientRegiments();
    expect(report(-15, "FRONTIER").title).toBe("Victory");
  });
});
