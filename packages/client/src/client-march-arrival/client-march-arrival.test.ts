import { describe, expect, it } from "vitest";
import { ARMY_OPEN_LAND_PACE, COMBAT_LOCK_MS, REGIMENT_REGROUP_MS, MUSTER_TRANSIT_MAX_TILES, MUSTER_TRANSIT_MS_PER_TILE, frontierClaimDurationMsAt } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { musterStatusText } from "../client-side-panel-html/client-side-panel-html.js";
import { aboutTimeText, marchArrivalMs, marchArrivalText, marchPathMs, withMarchArrival } from "./client-march-arrival.js";

const tile = (x: number, y: number, ownerId?: string): Tile => ({ x, y, terrain: "LAND", ...(ownerId ? { ownerId } : {}) }) as Tile;
const strip = (length: number, owners: Record<number, string> = {}): Map<string, Tile> =>
  new Map(Array.from({ length }, (_, i) => [`10,${10 + i}`, tile(10, 10 + i, owners[i])]));

describe("march arrival", () => {
  it("adds the walk from the flag and the claim of every tile before the target", () => {
    const path = [{ x: 10, y: 11 }, { x: 10, y: 12 }, { x: 10, y: 13 }];
    const ms = marchPathMs(path, "me", () => undefined);
    // Walks of 1, 1 and 2 tiles; two claims, each with a second before the next step.
    expect(ms).toBe(4 * MUSTER_TRANSIT_MS_PER_TILE + 2_000 + frontierClaimDurationMsAt(10, 11) + frontierClaimDurationMsAt(10, 12));
  });

  it("skips land already owned and counts a fight at its own length", () => {
    const tiles = strip(4, { 0: "me", 1: "me", 2: "foe", 3: "foe" });
    expect(marchArrivalMs({ me: "me", tiles }, { x: 10, y: 10 }, { x: 10, y: 13 })).toBe(3 * MUSTER_TRANSIT_MS_PER_TILE + 1_000 + COMBAT_LOCK_MS);
  });

  it("caps the walk of a far step, as the server does", () => {
    const path = Array.from({ length: 30 }, (_, i) => ({ x: 10, y: 11 + i }));
    expect(marchPathMs(path, "me", (_, y) => (y < 40 ? { ownerId: "me" } : undefined))).toBe(MUSTER_TRANSIT_MAX_TILES * MUSTER_TRANSIT_MS_PER_TILE);
  });

  // Owner 2026-12-31: the army regroups on each tile it wins and walks on from there.
  it("counts a regroup after each battle, and the walk from where the army then stands", () => {
    const path = [{ x: 10, y: 11 }, { x: 10, y: 12 }, { x: 10, y: 13 }, { x: 10, y: 14 }];
    const held = (_x: number, y: number) => (y === 12 ? { ownerId: "foe", ownershipState: "SETTLED" as const } : y === 13 ? { ownerId: "foe", ownershipState: "FRONTIER" as const } : { ownerId: "me" });
    // Walks of 1 (to the battle), 1 and 1; one battle, one tile of open land: the army stands on both.
    expect(marchPathMs(path, "me", held, true)).toBe(3 * MUSTER_TRANSIT_MS_PER_TILE + 2_000 + COMBAT_LOCK_MS * (1 + ARMY_OPEN_LAND_PACE) + REGIMENT_REGROUP_MS);
  });

  // Six-player playtest 2027-01-01 (pt-predator): "~8 min" stayed "~8 min" for eight minutes.
  it("takes the army along over open land, and says when part of the way is unexplored", () => {
    const path = Array.from({ length: 11 }, (_, i) => ({ x: 10, y: 11 + i }));
    const claims = path.slice(0, -1).reduce((sum, { x, y }) => sum + 1_000 + Math.round(frontierClaimDurationMsAt(x, y) * ARMY_OPEN_LAND_PACE), 0);
    expect(marchPathMs(path, "me", () => undefined, true)).toBe(11 * MUSTER_TRANSIT_MS_PER_TILE + claims);
    const flag = { mode: "MARCH", x: 10, y: 10, targetX: 10, targetY: 13 };
    const known = strip(4, { 0: "me" });
    expect(withMarchArrival({ me: "me", tiles: known }, [flag], 10_000)[0]?.arrival).not.toContain("unexplored");
    known.delete("10,12");
    expect(withMarchArrival({ me: "me", tiles: known }, [flag], 20_000)[0]?.arrival).toMatch(/^~\d+s, unexplored land on the way$/);
  });

  it("says the army regroups, how long, and when it arrives with that", () => {
    const flag = { mode: "MARCH" as const, amount: 100, x: 10, y: 80, targetX: 10, targetY: 81, nextActionAt: 130_000, regroupUntil: 130_000 };
    const tiles = new Map([80, 81].map((y) => [`10,${y}`, tile(10, y, y === 80 ? "me" : undefined)]));
    const [marching] = withMarchArrival({ me: "me", tiles }, [flag], 90_000);
    expect(musterStatusText(marching!, 90_000)).toBe("Regrouping at (10, 80) — 40s. Reaches (10, 81) in ~40s.");
  });

  it("says nothing without a land route", () => {
    const tiles = new Map<string, Tile>();
    for (let dx = -2; dx <= 2; dx += 1) for (let dy = -2; dy <= 2; dy += 1) tiles.set(`${10 + dx},${10 + dy}`, { ...tile(10 + dx, 10 + dy), terrain: "SEA" } as Tile);
    tiles.set("10,10", tile(10, 10, "me"));
    expect(marchArrivalText({ me: "me", tiles }, { x: 10, y: 10 }, { x: 10, y: 14 })).toBe("");
  });

  it("reads as a rounded time", () => {
    expect([2_000, 42_000, 239_000, 4_200_000].map(aboutTimeText)).toEqual(["~5s", "~40s", "~4 min", "~1 h 10 min"]);
  });

  it("ends a marching flag's status until it fights for the target itself", () => {
    const flag = { mode: "MARCH" as const, amount: 100, x: 10, y: 10, targetX: 10, targetY: 13, inFlight: true, fightX: 10, fightY: 11, fightClaim: true };
    const tiles = strip(4, { 0: "me" });
    const [marching] = withMarchArrival({ me: "me", tiles }, [flag], 90_000);
    expect(musterStatusText(marching!, 0)).toMatch(/^Claiming \(10, 11\)\. 2 tiles to go\. Reaches \(10, 13\) in ~\d+s\.$/);
    expect(musterStatusText({ ...marching!, fightY: 13, fightClaim: false }, 0)).not.toContain("Reaches");
    expect(withMarchArrival({ me: "me", tiles }, [{ ...flag, mode: "HOLD" as const }, { ...flag, regiments: [] }], 90_000).some((f) => f.arrival)).toBe(false);
  });

  // Six-player playtest 2026-12-30 (pt-warlord): "Reaches (20, 60) in ~2 min" with 7 manpower for 210 of land.
  it("promises only the least time while the pool can't pay for the land on the way", () => {
    const flag = { mode: "MARCH" as const, amount: 100, x: 10, y: 50, targetX: 10, targetY: 53 };
    const tiles = new Map([50, 51, 52, 53].map((y) => [`10,${y}`, tile(10, y, y === 50 ? "me" : undefined)]));
    const prices = { expandPriceAnchors: [{ x: 10, y: 50 }], expandDistanceCostMult: 1 } as unknown as Pick<ClientState, "expandPriceAnchors" | "expandDistanceCostMult">;
    const status = (manpower: number, at: number): string => musterStatusText(withMarchArrival({ me: "me", tiles, manpower, ...prices }, [flag], at)[0]!, 0);
    expect(status(7, 90_000)).toContain("or more: the land on the way costs more manpower than you have.");
    expect(status(7, 90_000)).toContain("Reaches (10, 53) in ~");
    expect(status(5_000, 90_000)).toContain("Reaches (10, 53)");
    expect(status(5_000, 90_000)).not.toContain("or more");
  });
});
