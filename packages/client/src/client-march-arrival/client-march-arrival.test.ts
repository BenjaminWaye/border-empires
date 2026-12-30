import { describe, expect, it } from "vitest";
import { COMBAT_LOCK_MS, MUSTER_TRANSIT_MAX_TILES, MUSTER_TRANSIT_MS_PER_TILE, frontierClaimDurationMsAt } from "@border-empires/shared";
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
