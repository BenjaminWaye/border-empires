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
  return rankWorldbreakerTargets(valid, { tiles: map, me: "me", keyFor: key, wrapX: (x) => x, wrapY: (y) => y, isFriendlyTile: (t) => allies.includes(t.ownerId ?? ""), worldWidth: 1000, worldHeight: 1000 });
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

  it("leaves out a truce partner's or ally's town as an aim point (the server refuses it)", () => {
    const ranked = rank([land(10, 10, "truce", town("Pact", 9_000_000)), land(50, 50, "b", town("Foe", 200_000))], ["truce"]);
    expect(ranked.map((t) => t.headline)).toEqual(["Foe"]);
  });

  it("leaves out land under a rival's active Aegis Dome, and spares it inside a crater", () => {
    const dome = land(30, 30, "b", { economicStructure: { type: "AEGIS_DOME", ownerId: "b", status: "active" } } as Partial<Tile>);
    const ranked = rank([dome, land(40, 30, "b", town("Capital", 9_000_000)), land(70, 30, "b", town("Outpost", 300_000)), land(56, 30, "b"), land(55, 30, "b", town("Edge", 9_000_000))]);
    // Capital (10 from the dome) and Edge (25 away) are covered; 56,30 is just outside, so its crater spares Edge.
    expect(ranked.map((t) => t.headline)).toEqual(["Outpost"]);
  });

  it("counts a Settlement sent without a population like the server does", () => {
    const ranked = rank([land(10, 10, "a", { town: { name: "Hamlet", populationTier: "SETTLEMENT" } } as unknown as Partial<Tile>)]);
    expect(ranked[0]).toMatchObject({ populationLost: 800, townsDestroyed: 1 });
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
    expect(pickWorldbreakerTarget(s, "50,50")).toBe(true);
    expect(s.crystalTargeting.rankIndex).toBe(1);
    expect(pickWorldbreakerTarget(s, "50,50")).toBe(false);
  });

  it("never fires on the first tap at the target picked for you (armed or Prev/Next)", () => {
    const s = state();
    // Arming selected 10,10 and framed it; the player taps it to look.
    expect(pickWorldbreakerTarget(s, "10,10")).toBe(true);
    stepWorldbreakerTarget(s, 1);
    stepWorldbreakerTarget(s, -1);
    expect(pickWorldbreakerTarget(s, "10,10")).toBe(true);
    expect(pickWorldbreakerTarget(s, "10,10")).toBe(false);
  });
});
