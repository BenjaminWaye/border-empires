import { describe, expect, it } from "vitest";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { rankWorldbreakerTargets, worldbreakerTargetSummary } from "./client-worldbreaker-targets.js";
import { pickWorldbreakerTarget, stepWorldbreakerTarget } from "./client-worldbreaker-targeting.js";

const key = (x: number, y: number): string => `${x},${y}`;
const land = (x: number, y: number, ownerId: string, extra: Partial<Tile> = {}): Tile => ({ x, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", ...extra }) as Tile;
const town = (name: string, population: number) => ({ town: { name, population } }) as unknown as Partial<Tile>;
const rank = (tiles: Tile[], allies: string[] = []) => {
  const map = new Map(tiles.map((t) => [key(t.x, t.y), t]));
  const valid = tiles.filter((t) => t.ownerId !== "me" && !allies.includes(t.ownerId ?? "")).map((t) => key(t.x, t.y));
  return rankWorldbreakerTargets(valid, { tiles: map, me: "me", keyFor: key, wrapX: (x) => x, wrapY: (y) => y, isTileOwnedByAlly: (t) => allies.includes(t.ownerId ?? ""), worldWidth: 1000, worldHeight: 1000 });
};

// Playtest 2026-12-19: aiming meant hunting the map; the card now steps through the best craters.
describe("rankWorldbreakerTargets", () => {
  it("puts the biggest crater first and names its largest town", () => {
    const ranked = rank([land(10, 10, "a", town("Smallville", 200_000)), land(50, 50, "b", town("Aurispire", 9_600_000))]);
    expect(ranked.map((t) => t.headline)).toEqual(["Aurispire", "Smallville"]);
    expect(worldbreakerTargetSummary(ranked[0]!)).toBe("Aurispire · −5M pop");
    expect(worldbreakerTargetSummary(ranked[1]!)).toBe("Smallville · −200K pop · 1 town wiped out");
  });

  it("aims between neighbours to hit more, and spaces picks so craters don't overlap", () => {
    const ranked = rank([land(10, 10, "a", town("West", 3_000_000)), land(11, 10, "a"), land(12, 10, "a", town("East", 3_000_000))]);
    expect(ranked[0]).toMatchObject({ x: 11, y: 10, townsDestroyed: 2 });
    expect(ranked).toHaveLength(1);
  });

  it("spares your own and allied tiles in the crater", () => {
    const ranked = rank([land(10, 10, "rival", { fort: {} } as Partial<Tile>), land(11, 10, "me", town("Home", 9_000_000)), land(9, 10, "ally", town("Friend", 9_000_000))], ["ally"]);
    expect(ranked[0]).toMatchObject({ populationLost: 0, buildingsDestroyed: 1 });
  });
});

describe("Worldbreaker targeting steps", () => {
  const ranked = rank([land(10, 10, "a", town("A", 9_000_000)), land(50, 50, "b", town("B", 1_000_000))]);
  const state = () => ({ selected: { x: 10, y: 10 }, crystalTargeting: { ranked, rankIndex: 0, validTargets: new Set<string>(), focusPending: false } }) as unknown as ClientState;

  it("Next and Prev wrap around and ask for the camera", () => {
    const s = state();
    stepWorldbreakerTarget(s, 1);
    expect(s.selected).toEqual({ x: 50, y: 50 });
    expect(s.crystalTargeting.focusPending).toBe(true);
    stepWorldbreakerTarget(s, 1);
    expect(s.selected).toEqual({ x: 10, y: 10 });
    stepWorldbreakerTarget(s, -1);
    expect(s.crystalTargeting.rankIndex).toBe(1);
  });

  it("a first tap only picks; a second tap on the same tile fires", () => {
    const s = state();
    expect(pickWorldbreakerTarget(s, { x: 10, y: 10 }, 50, 50)).toBe(true);
    expect(s.crystalTargeting.rankIndex).toBe(1);
    expect(pickWorldbreakerTarget(s, { x: 50, y: 50 }, 50, 50)).toBe(false);
  });
});
