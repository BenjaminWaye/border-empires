// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townsBodyHtml } from "../client-hud-v2/client-hud-v2-towns.js";
import { townListCardHtml } from "./client-town-list.js";
import { emptyTownsHtml, emptyTownsStep, resetEmptyTownsStepCacheForTests } from "./client-town-empty-step.js";

const tile = (x: number, y: number, extra: Record<string, unknown> = {}): Tile => ({ x, y, terrain: "LAND", ...extra }) as unknown as Tile;
const mine = (x: number, y: number): Tile => tile(x, y, { ownerId: "me", ownershipState: "SETTLED" });
const town = (name: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ town: { type: "MARKET", populationTier: "TOWN", name }, ...extra });
const state = (tiles: Tile[], manpower = 500) => {
  const s = createInitialState();
  s.me = "me";
  s.manpower = manpower;
  s.homeTile = { x: 0, y: 0 };
  s.tiles = new Map(tiles.map((t) => [`${t.x},${t.y}`, t]));
  s.discoveredTiles = new Set(s.tiles.keys());
  return s;
};
const sort = { key: "gold", descending: true } as const;

// Playtest Run 7 (18 Dec): with 0 towns the Towns screen said only "No towns yet", and two players quit.
describe("Towns screen with no town", () => {
  afterEach(() => resetEmptyTownsStepCacheForTests());

  it("offers the cheapest town in reach, with its cost, as a button that opens it", () => {
    const s = state([mine(0, 0), mine(1, 0), tile(2, 0, town("Kettlenook")), tile(3, 0), tile(4, 0), tile(5, 0, town("Farhaven"))]);
    const step = emptyTownsStep(s);
    expect(step).toMatchObject({ kind: "town", x: 2, y: 0, name: "Kettlenook", insurgent: false, manpowerShort: 0 });
    const html = townsBodyHtml([], sort, undefined, step);
    expect(html).toContain('data-v2-towns-next="2,0"');
    expect(html).toContain("Take Kettlenook");
    expect(html).toMatch(/Expand To · \d+ MP/);
    // The older Towns panel shows the same step; its tap jumps to the town like a row.
    expect(townListCardHtml(s.tiles, "me", undefined, undefined, () => step)).toContain('data-town-list-jump="2,0"');
  });

  it("offers an Insurgent town as an attack, and says how much manpower is missing", () => {
    const s = state([mine(0, 0), tile(1, 0, town("Ashgate", { ownerId: "barbarian-1", ownershipState: "SETTLED" }))], 0);
    const step = emptyTownsStep(s);
    expect(step).toMatchObject({ kind: "town", x: 1, y: 0, insurgent: true });
    const html = emptyTownsHtml(step, "data-v2-towns-next", "v2s-empty");
    expect(html).toContain("Retake Ashgate");
    expect(html).toContain("Attack ·");
    expect(html).toContain("more MP");
  });

  it("skips towns other Houses hold", () => {
    const s = state([mine(0, 0), tile(1, 0, town("Rivalton", { ownerId: "ai-1", ownershipState: "SETTLED" }))]);
    expect(emptyTownsStep(s)?.kind).not.toBe("town");
  });

  it("points a landless House at Redeploy", () => {
    const s = state([]);
    s.houseLandless = true;
    expect(emptyTownsStep(s)).toEqual({ kind: "redeploy" });
    expect(emptyTownsHtml({ kind: "redeploy" }, "data-v2-towns-next", "v2s-empty")).toContain("Redeploy");
  });

  it("with no town in sight, points at ground to explore", () => {
    const s = state([mine(0, 0)]);
    const step = emptyTownsStep(s);
    expect(step?.kind).toBe("explore");
    expect(emptyTownsHtml(step, "data-v2-towns-next", "v2s-empty")).toContain("Explore");
  });
});
