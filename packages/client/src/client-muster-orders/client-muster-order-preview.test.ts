import { describe, expect, it } from "vitest";
import { WORLD_WIDTH } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { mapGuideRingTiles } from "../client-house-charges/client-map-guide-ring-tiles.js";
import { ORDER_PREVIEW_MAX_TILES, orderPreview, orderPreviewMarks, orderPreviewTiles, setOrderPreview, type OrderPreview } from "./client-muster-order-preview.js";
import { orderMarks, orderPathDots, type OrderMarksState } from "./client-muster-order-marks.js";

// Your land is the column x = 50 (y 48..52) with the flag at (50,50). East, at x = 51, House "rival"
// holds a one-tile-wide strip, except (51,50), which is the tip of a block of rival land (51..53, 49..51),
// so (51,50) is the deepest border tile. West, (49,50) is an Insurgent camp.
const tile = (x: number, y: number, extra: Partial<Tile> = {}): Tile => ({ x, y, terrain: "LAND", ...extra }) as Tile;

const makeState = (extra: Tile[] = []) => {
  const tiles = new Map<string, Tile>();
  const put = (t: Tile): void => void tiles.set(`${t.x},${t.y}`, t);
  for (let y = 48; y <= 52; y += 1) put(tile(50, y, { ownerId: "me", ownershipState: "SETTLED" }));
  for (const y of [48, 52]) put(tile(51, y, { ownerId: "rival", ownershipState: "FRONTIER" }));
  for (let x = 51; x <= 53; x += 1) for (let y = 49; y <= 51; y += 1) put(tile(x, y, { ownerId: "rival", ownershipState: "SETTLED" }));
  put(tile(49, 50, { ownerId: "barbarian-1", ownershipState: "BARBARIAN" }));
  for (const t of extra) put(t);
  return { me: "me", tiles, allies: [] as string[], activeTruces: [], selected: undefined as { x: number; y: number } | undefined, tilesRevision: 1, orderPreview: undefined as OrderPreview | undefined };
};

const keys = (tiles: ReadonlyArray<{ x: number; y: number }>): string[] => tiles.map((t) => `${t.x},${t.y}`);

describe("orderPreviewTiles", () => {
  it("Stay goes after nothing", () => {
    expect(orderPreviewTiles(makeState(), 50, 50, "stay", undefined)).toEqual([]);
  });

  it("Hold the border rings only frontier and Insurgent tiles, never settled land", () => {
    expect(keys(orderPreviewTiles(makeState(), 50, 50, "hold", undefined)).sort()).toEqual(["49,50", "51,48", "51,52"]);
  });

  it("Take towns rings the enemy town in sight", () => {
    const state = makeState([tile(53, 50, { ownerId: "rival", ownershipState: "SETTLED", town: {} as NonNullable<Tile["town"]> })]);
    expect(keys(orderPreviewTiles(state, 50, 50, "towns", undefined))).toEqual(["53,50"]);
  });

  it("Take towns with no town in sight rings the deepest border tile of the House first", () => {
    const tiles = orderPreviewTiles(makeState(), 50, 50, "towns", undefined);
    expect(keys(tiles)[0]).toBe("51,50");
    // Final review of #3241: the server takes Insurgent land on the way while digging (same rank), so the
    // preview marks the Insurgent camp too, rather than show a path the first attack doesn't follow.
    expect(keys(tiles)).toContain("49,50");
  });

  it("Take towns keeps digging into the House it already dug into (the flag's pinned House)", () => {
    // A second House holds more land touching yours, but the flag is pinned on "rival".
    const extra: Tile[] = [];
    for (let y = 46; y <= 54; y += 1) extra.push(tile(49, y, { ownerId: "other", ownershipState: "FRONTIER" }));
    extra.push(...[46, 47, 53, 54].map((y) => tile(50, y, { ownerId: "me", ownershipState: "SETTLED" })));
    const state = makeState(extra);
    expect(new Set(orderPreviewTiles(state, 50, 50, "towns", undefined).map((t) => state.tiles.get(`${t.x},${t.y}`)?.ownerId))).toEqual(new Set(["other"]));
    expect(new Set(orderPreviewTiles(state, 50, 50, "towns", "rival").map((t) => state.tiles.get(`${t.x},${t.y}`)?.ownerId))).toEqual(new Set(["rival"]));
  });

  it("Take towns with no House in sight marks the Insurgent land it clears while it looks", () => {
    const state = makeState();
    for (const [key, t] of [...state.tiles]) if (t.ownerId === "rival") state.tiles.delete(key);
    expect(keys(orderPreviewTiles(state, 50, 50, "towns", undefined))).toEqual(["49,50"]);
  });

  // Screenshot 2026-12-13: an Insurgent town five tiles off, seen before but in the fog now, got "No enemy
  // town or House land in sight in reach" -- territory sees one tile past your land.
  it("Take towns rings an Insurgent town it has seen, though it sits in the fog now", () => {
    const state = makeState();
    for (const [key, t] of [...state.tiles]) if (t.ownerId === "rival" || t.ownerId === "barbarian-1") state.tiles.delete(key);
    for (const x of [47, 48, 49]) state.tiles.set(`${x},50`, tile(x, 50, { fogged: x < 49 }));
    state.tiles.set("46,50", tile(46, 50, { ownerId: "barbarian-1", ownershipState: "SETTLED", fogged: true }));
    state.tiles.set("45,50", tile(45, 50, { ownerId: "barbarian-1", ownershipState: "SETTLED", fogged: true, town: {} as NonNullable<Tile["town"]> }));
    const preview = orderPreview(state, 50, 50, "towns", undefined);
    expect(keys(preview.tiles)).toEqual(["45,50"]);
    expect(preview.line).toBe("Marked: 1 enemy town in reach. It attacks only their Houses on the way.");
    // Across water the flag never goes after it (the server's walk doesn't reach it), so it isn't marked.
    state.tiles.set("47,50", tile(47, 50, { terrain: "SEA" } as Partial<Tile>));
    expect(orderPreview(state, 50, 50, "towns", undefined).tiles).toEqual([]);
  });

  it("Take towns ignores a town whose House it cannot reach, and digs instead", () => {
    // "far"'s town sits away from your land, and no "far" land touches yours.
    const state = makeState([tile(56, 56, { ownerId: "far", ownershipState: "SETTLED", town: {} as NonNullable<Tile["town"]> })]);
    expect(keys(orderPreviewTiles(state, 50, 50, "towns", undefined))[0]).toBe("51,50");
  });

  it("explains what is ringed, or why nothing is", () => {
    const named = (id: string): string => `House ${id}`;
    expect(orderPreview(makeState(), 50, 50, "towns", undefined, named).line).toBe("No town in sight. Marked: where it digs into House rival's land to find one.");
    expect(orderPreview(makeState(), 50, 50, "losses", "nobody", named).line).toMatch(/House nobody has no land in sight/);
    expect(orderPreview(makeState(), 50, 50, "stay", undefined).tiles).toEqual([]);
  });

  it("Inflict losses rings the House's flags first, and never another House", () => {
    const state = makeState([tile(52, 50, { ownerId: "rival", ownershipState: "SETTLED", muster: { ownerId: "rival", amount: 10, mode: "HOLD", updatedAt: 0 } })]);
    expect(keys(orderPreviewTiles(state, 50, 50, "losses", "rival"))).toEqual(["52,50"]);
    expect(orderPreviewTiles(state, 50, 50, "losses", "someone-else")).toEqual([]);
  });

  it("skips tiles in the fog and allied land", () => {
    const state = makeState([tile(49, 52, { ownerId: "barbarian-2", ownershipState: "BARBARIAN", fogged: true })]);
    state.allies.push("rival");
    expect(keys(orderPreviewTiles(state, 50, 50, "advance", undefined))).toEqual(["49,50"]);
  });

  it(`rings at most ${ORDER_PREVIEW_MAX_TILES} tiles`, () => {
    const extra: Tile[] = [];
    for (let y = 40; y <= 60; y += 1) {
      if (y < 48 || y > 52) extra.push(tile(50, y, { ownerId: "me", ownershipState: "SETTLED" }), tile(51, y, { ownerId: "rival", ownershipState: "FRONTIER" }));
    }
    expect(orderPreviewTiles(makeState(extra), 50, 50, "advance", undefined)).toHaveLength(ORDER_PREVIEW_MAX_TILES);
  });
});

describe("order marks", () => {
  // Owner 2026-12-09: the targets read as the flag's own marks (red, with a path from the flag), not as the
  // onboarding guide's gold rings, in both renderers (client-muster-order-marks.ts).
  it("marks the panel's preview until it runs out, and keeps it out of the guide rings", () => {
    const state = { ...makeState(), onboardingHighlightTiles: [], houseCharges: [], houseChargeFocusId: undefined } as unknown as Parameters<typeof mapGuideRingTiles>[0] & OrderMarksState;
    (state as unknown as ReturnType<typeof makeState>).tiles.set("46,50", tile(46, 50, { ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 50, mode: "HOLD", updatedAt: 0 } }));
    setOrderPreview(state as { orderPreview: OrderPreview | undefined }, { x: 46, y: 50 }, [{ x: 51, y: 50 }], 2_000);
    const marks = orderMarks(state, 1_000);
    expect(keys(marks.targets)).toEqual(["51,50"]);
    expect(marks.pathDots.length).toBeGreaterThan(3);
    expect(marks.pathDots.every((dot) => dot.y === 50 && dot.x > 46 && dot.x < 51)).toBe(true);
    expect(mapGuideRingTiles(state, 1_000)).toEqual([]);
    expect(orderMarks(state, 3_000).targets).toEqual([]);
  });

  // Review of the panel rework: a flag lost with the panel open kept its marks until the panel closed.
  it("marks nothing once the flag is gone", () => {
    const state = makeState();
    state.tiles.set("50,50", tile(50, 50, { ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 50, mode: "HOLD", updatedAt: 0 } }));
    const withPreview = state as typeof state & { orderPreview: OrderPreview | undefined };
    setOrderPreview(withPreview, { x: 50, y: 50 }, [{ x: 51, y: 50 }]);
    expect(orderMarks(withPreview, 0).targets).toHaveLength(1);
    state.tiles.set("50,50", tile(50, 50, { ownerId: "rival", ownershipState: "FRONTIER" }));
    expect(orderMarks(withPreview, 0).targets).toEqual([]);
  });

  it("runs the path the short way round the world edge", () => {
    const dots = orderPathDots({ x: WORLD_WIDTH - 2, y: 10 }, { x: 2, y: 10 });
    expect(dots.length).toBeGreaterThan(0);
    expect(dots.every((dot) => dot.x > WORLD_WIDTH - 2 || dot.x < 2)).toBe(true);
  });

  it("marks what a selected flag of yours is going after", () => {
    const state = makeState();
    state.tiles.set("50,50", tile(50, 50, { ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 50, mode: "HOLD", focus: "BORDER", updatedAt: 0 } }));
    expect(orderPreviewMarks(state, 0)).toBeUndefined();
    state.selected = { x: 50, y: 50 };
    expect(keys(orderPreviewMarks(state, 0)!.tiles).sort()).toEqual(["49,50", "51,48", "51,52"]);
    expect(orderPreviewMarks(state, 0)!.from).toEqual({ x: 50, y: 50 });
  });

  // Playtest 2026-12-26: Stay said the same sentence twice (its order line, then this summary).
  it("adds no summary of its own for Stay, which marks nothing", () => {
    expect(orderPreview(makeState(), 50, 50, "stay", undefined)).toEqual({ tiles: [], line: "" });
  });
});
