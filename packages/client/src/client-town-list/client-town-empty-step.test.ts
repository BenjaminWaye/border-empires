// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townsBodyHtml } from "../client-hud-v2/client-hud-v2-towns.js";
import { emptyTownsClick } from "../client-hud-v2/client-hud-v2-towns-empty-click.js";
import { EMPTY_TOWNS_SCAN_INTERVAL_MS, emptyTownsStep, resetEmptyTownsStepCacheForTests } from "./client-town-empty-step.js";
import { emptyTownsHtml, expandStepCost } from "./client-town-empty-step-html.js";

const tile = (x: number, y: number, extra: Record<string, unknown> = {}): Tile => ({ x, y, terrain: "LAND", ...extra }) as unknown as Tile;
const mine = (x: number, y: number): Tile => tile(x, y, { ownerId: "me", ownershipState: "SETTLED" });
const town = (name: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ town: { type: "MARKET", populationTier: "TOWN", name }, ...extra });
const sea = (x: number, y: number): Tile => tile(x, y, { terrain: "SEA" });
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
/** Your one tile at (10, 10), cut off by sea on every side. */
const islandOfOne = (): Tile[] => [mine(10, 10), ...[[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([dx, dy]) => sea(10 + dx!, 10 + dy!))];
const sort = { key: "gold", descending: true } as const;

// Playtest Run 7 (18 Dec): with 0 towns the Towns screen said only "No towns yet", and two players quit.
describe("Towns screen with no town", () => {
  afterEach(() => resetEmptyTownsStepCacheForTests());

  it("offers the cheapest neutral town in reach: Expand To, then Garrison of the town and its ring", () => {
    const s = state([mine(0, 0), mine(1, 0), tile(2, 0, town("Kettlenook")), tile(3, 0), tile(2, 1), tile(5, 0, town("Farhaven"))]);
    const step = emptyTownsStep(s);
    expect(step).toMatchObject({ kind: "expand", x: 2, y: 0, name: "Kettlenook", priced: true, garrisonManpower: 20, manpowerShort: 0 });
    // The Garrison price is a range, as the town's own Garrison button gives it (client-town-ring-garrison.ts).
    expect(step?.kind === "expand" && step.priced ? step.ringTiles : -1).toBeGreaterThan(0);
    const html = townsBodyHtml([], sort, undefined, step);
    expect(html).toContain('data-v2-towns-next="2,0"');
    expect(html).toContain("Take Kettlenook");
    expect(html).toMatch(/Expand To \d+ MP, then Garrison 20–\d+ MP/);
  });

  it("says what manpower and coin are still short", () => {
    const s = state([mine(0, 0), tile(1, 0, town("Kettlenook"))], 0, 0);
    expect(emptyTownsHtml(emptyTownsStep(s), "v2s-empty")).toMatch(/need \d+ more MP/);
    // Claims and garrisons cost no coin today; the coin line still shows whenever one costs any.
    expect(expandStepCost({ expandManpower: 25, expandGold: 4, garrisonManpower: 20, garrisonGold: 0, ringTiles: 0, manpowerShort: 5, goldShort: 3 }))
      .toBe("Expand To 25 MP, then Garrison 20 MP · 4 + 0 coin · need 5 more MP · need 3 more coin");
  });

  it("offers a remembered (fogged) neutral town: Expand To works on it", () => {
    const s = state([mine(0, 0), tile(1, 0, town("Mistholm", { fogged: true }))]);
    expect(emptyTownsStep(s)).toMatchObject({ kind: "expand", name: "Mistholm" });
  });

  it("never suggests an attack: Insurgent and rival towns are skipped", () => {
    const s = state([mine(0, 0), tile(1, 0, town("Ashgate", { ownerId: "barbarian", ownershipState: "SETTLED" })), tile(0, 1, town("Rivalton", { ownerId: "ai-1" }))]);
    expect(emptyTownsStep(s)?.kind).toBe("explore");
  });

  // Review of #3355: Explore was only offered when no neutral town was known at all.
  it("points at ground to explore when the towns it knows can't be reached", () => {
    const s = state([...islandOfOne(), tile(14, 14, town("Faraway"))]);
    const step = emptyTownsStep(s);
    expect(step?.kind).toBe("explore");
    expect(emptyTownsHtml(step, "v2s-empty")).toContain('data-v2-towns-explore="');
  });

  it("points a landless House at Redeploy", () => {
    const s = state([]);
    s.houseLandless = true;
    expect(emptyTownsStep(s)).toEqual({ kind: "redeploy" });
    expect(emptyTownsHtml({ kind: "redeploy" }, "v2s-empty")).toContain("Redeploy");
  });

  it("keeps nothing while none of your land is loaded yet", () => {
    const s = state([tile(1, 0, town("Kettlenook"))]);
    expect(emptyTownsStep(s, 0)).toBeUndefined();
    s.tiles.set("0,0", mine(0, 0));
    expect(emptyTownsStep(s, 1)).toMatchObject({ kind: "expand", name: "Kettlenook" });
  });

  it("rescans at most every 10 s, even as your land grows, but drops a town that stopped being neutral at once", () => {
    const s = state([mine(0, 0), tile(1, 0), tile(0, 1), tile(0, 2, town("Farhaven"))]);
    expect(emptyTownsStep(s, 0)).toMatchObject({ name: "Farhaven" });
    // A closer town comes into view and you gain a tile: kept until the 10 s are up.
    s.tiles.set("1,0", tile(1, 0, town("Kettlenook")));
    s.ownedT = 5;
    expect(emptyTownsStep(s, 5_000)).toMatchObject({ name: "Farhaven" });
    expect(emptyTownsStep(s, EMPTY_TOWNS_SCAN_INTERVAL_MS)).toMatchObject({ name: "Kettlenook" });
    // The kept town taken by someone else is dropped on the next render.
    s.tiles.set("1,0", tile(1, 0, town("Kettlenook", { ownerId: "ai-1" })));
    expect(emptyTownsStep(s, EMPTY_TOWNS_SCAN_INTERVAL_MS + 1)).toMatchObject({ name: "Farhaven" });
  });
});

describe("tapping the no-town step", () => {
  const deps = (s: ReturnType<typeof state>) => ({
    state: s,
    wrapX: (x: number) => x,
    wrapY: (y: number) => y,
    requestViewRefresh: vi.fn(),
    actionFlow: { openSingleTileActionMenu: vi.fn(), handleTileSelection: vi.fn() } as never
  });
  const button = (html: string): Element => {
    document.body.innerHTML = html;
    return document.querySelector(".empty-towns-step")!;
  };

  it("opens the town's own tile menu", () => {
    const s = state([mine(0, 0), tile(1, 0, town("Kettlenook"))]);
    const d = deps(s);
    const close = vi.fn();
    expect(emptyTownsClick(d, button(emptyTownsHtml(emptyTownsStep(s), "v2s-empty")), close)).toBe(true);
    expect(close).toHaveBeenCalled();
    expect((d.actionFlow as unknown as { openSingleTileActionMenu: ReturnType<typeof vi.fn> }).openSingleTileActionMenu).toHaveBeenCalledWith(s.tiles.get("1,0"), expect.any(Number), expect.any(Number));
  });

  // Review of #3355: unexplored ground is not in state.tiles, so opening "its menu" did nothing.
  it("taps unexplored ground for Explore the way a map tap does", () => {
    const s = state(islandOfOne());
    const d = deps(s);
    const step = emptyTownsStep(s);
    expect(step?.kind).toBe("explore");
    if (step?.kind !== "explore") return;
    expect(emptyTownsClick(d, button(emptyTownsHtml(step, "v2s-empty")), vi.fn())).toBe(true);
    expect((d.actionFlow as unknown as { handleTileSelection: ReturnType<typeof vi.fn> }).handleTileSelection).toHaveBeenCalledWith(step.x, step.y, expect.any(Number), expect.any(Number));
  });
});
