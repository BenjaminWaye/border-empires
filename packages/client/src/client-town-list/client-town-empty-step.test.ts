// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townsBodyHtml } from "../client-hud-v2/client-hud-v2-towns.js";
import {
  EMPTY_TOWNS_SCAN_INTERVAL_MS,
  emptyTownsSearchStats,
  emptyTownsStep,
  resetEmptyTownsStepCacheForTests,
  type EmptyTownsAttackAction
} from "./client-town-empty-step.js";
import { emptyTownsHtml, expandStepCost } from "./client-town-empty-step-html.js";

const tile = (x: number, y: number, extra: Record<string, unknown> = {}): Tile => ({ x, y, terrain: "LAND", ...extra }) as unknown as Tile;
const mine = (x: number, y: number): Tile => tile(x, y, { ownerId: "me", ownershipState: "SETTLED" });
const town = (name: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ town: { type: "MARKET", populationTier: "TOWN", name }, ...extra });
const insurgentTown = (x: number, y: number, name: string): Tile => tile(x, y, town(name, { ownerId: "barbarian-1", ownershipState: "SETTLED" }));
const state = (tiles: Tile[], manpower = 500, gold = 500) => {
  const s = createInitialState();
  s.me = "me";
  s.manpower = manpower;
  s.gold = gold;
  s.settleManpowerCost = 20;
  s.homeTile = { x: 0, y: 0 };
  s.tiles = new Map(tiles.map((t) => [`${t.x},${t.y}`, t]));
  s.discoveredTiles = new Set(s.tiles.keys());
  return s;
};
const sort = { key: "gold", descending: true } as const;
/** The tile menu's Launch Attack: enabled only where `enabledAt` says (bordering land or a linked dock). */
const attackMenu = (enabledAt: string[]): EmptyTownsAttackAction => (t) =>
  enabledAt.includes(`${t.x},${t.y}`) ? { detail: "62% win chance", cost: "est. 40 manpower" } : undefined;

// Playtest Run 7 (18 Dec): with 0 towns the Towns screen said only "No towns yet", and two players quit.
describe("Towns screen with no town", () => {
  afterEach(() => resetEmptyTownsStepCacheForTests());

  it("offers the cheapest neutral town in reach: Expand To, then Garrison, with both prices", () => {
    const s = state([mine(0, 0), mine(1, 0), tile(2, 0, town("Kettlenook")), tile(3, 0), tile(4, 0), tile(5, 0, town("Farhaven"))]);
    const step = emptyTownsStep(s);
    expect(step).toMatchObject({ kind: "expand", x: 2, y: 0, name: "Kettlenook", garrisonManpower: 20, manpowerShort: 0, goldShort: 0 });
    const html = townsBodyHtml([], sort, undefined, step);
    expect(html).toContain('data-v2-towns-next="2,0"');
    expect(html).toContain("Take Kettlenook");
    expect(html).toMatch(/Expand To \d+ MP, then Garrison 20 MP/);
  });

  it("says what manpower and coin are still short", () => {
    const s = state([mine(0, 0), tile(1, 0, town("Kettlenook"))], 0, 0);
    expect(emptyTownsHtml(emptyTownsStep(s), "data-v2-towns-next", "v2s-empty")).toMatch(/need \d+ more MP/);
    // Claims and garrisons are free of coin today; the coin line still shows whenever one costs any.
    expect(expandStepCost({ kind: "expand", x: 1, y: 0, name: "K", expandManpower: 25, expandGold: 4, garrisonManpower: 20, garrisonGold: 0, manpowerShort: 5, goldShort: 3 }))
      .toBe("Expand To 25 MP, then Garrison 20 MP · 4 coin · need 5 more MP · need 3 more coin");
  });

  it("offers a remembered (fogged) neutral town: Expand To works on it", () => {
    const s = state([mine(0, 0), tile(1, 0, town("Mistholm", { fogged: true }))]);
    expect(emptyTownsStep(s)).toMatchObject({ kind: "expand", name: "Mistholm" });
  });

  it("prefers a safe Expand To over an attack, even when the attack is nearer", () => {
    const s = state([mine(0, 0), insurgentTown(1, 0, "Ashgate"), tile(0, 1), tile(0, 2, town("Kettlenook"))]);
    expect(emptyTownsStep(s, { attackAction: attackMenu(["1,0"]) })).toMatchObject({ kind: "expand", name: "Kettlenook" });
  });

  it("with no neutral town reachable, offers an Insurgent town the menu can attack, with its win chance", () => {
    const s = state([mine(0, 0), insurgentTown(1, 0, "Ashgate")]);
    const request = vi.fn();
    const step = emptyTownsStep(s, { attackAction: attackMenu(["1,0"]), requestAttackPreview: request });
    expect(step).toMatchObject({ kind: "attack", x: 1, y: 0, name: "Ashgate", winChance: "62% win chance" });
    expect(request).toHaveBeenCalledTimes(1);
    const html = emptyTownsHtml(step, "data-v2-towns-next", "v2s-empty");
    // "Take", not "Retake": Insurgent towns were usually never yours.
    expect(html).toContain("Take Ashgate");
    expect(html).toContain("Attack · 62% win chance · est. 40 manpower");
  });

  // Review of #3355: a non-bordering Insurgent town opened a menu whose only action was greyed out.
  it("skips an Insurgent town whose attack the menu would grey out (not bordering, no dock)", () => {
    const s = state([mine(0, 0), insurgentTown(4, 4, "Ashgate")]);
    expect(emptyTownsStep(s, { attackAction: attackMenu([]) })?.kind).toBe("explore");
  });

  it("skips towns other Houses hold", () => {
    const s = state([mine(0, 0), tile(1, 0, town("Rivalton", { ownerId: "ai-1", ownershipState: "SETTLED" }))]);
    expect(emptyTownsStep(s)?.kind).toBe("explore");
  });

  // Review of #3355: Explore was only offered when no neutral town was known at all.
  it("points at ground to explore when the towns it knows can't be reached", () => {
    const sea = (x: number, y: number): Tile => tile(x, y, { terrain: "SEA" });
    const ring = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([dx, dy]) => sea(10 + dx!, 10 + dy!));
    const s = state([mine(10, 10), ...ring, tile(14, 14, town("Faraway"))]);
    const step = emptyTownsStep(s);
    expect(step?.kind).toBe("explore");
    expect(emptyTownsHtml(step, "data-v2-towns-next", "v2s-empty")).toContain("Explore");
  });

  it("points a landless House at Redeploy", () => {
    const s = state([]);
    s.houseLandless = true;
    expect(emptyTownsStep(s)).toEqual({ kind: "redeploy" });
    expect(emptyTownsHtml({ kind: "redeploy" }, "data-v2-towns-next", "v2s-empty")).toContain("Redeploy");
  });

  it("rescans at most every 10 s, or at once when your land changes", () => {
    const s = state([mine(0, 0), tile(1, 0, town("Kettlenook"))]);
    s.ownedT = 1;
    emptyTownsStep(s, { now: 0 });
    emptyTownsStep(s, { now: 5_000 });
    expect(emptyTownsSearchStats.scans).toBe(1);
    emptyTownsStep(s, { now: EMPTY_TOWNS_SCAN_INTERVAL_MS });
    expect(emptyTownsSearchStats.scans).toBe(2);
    s.ownedT = 2;
    emptyTownsStep(s, { now: EMPTY_TOWNS_SCAN_INTERVAL_MS + 1 });
    expect(emptyTownsSearchStats.scans).toBe(3);
  });
});
