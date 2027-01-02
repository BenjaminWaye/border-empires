import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { flagTilesToward } from "../client-tutorial-guide/tutorial-guide-camp-input.js";
import type { Tile } from "../client-types.js";
import { exposedFlagNote, landIsExposed } from "./client-regiments-flag-exposed.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

const tile = (x: number, ownerId: string, extra: Partial<Tile> = {}): Tile => ({ x, y: 5, terrain: "LAND", ownerId, ownershipState: "FRONTIER", ...extra }) as Tile;
const world = (...tiles: Tile[]) => ({ me: "me", allies: ["friend"], tiles: new Map(tiles.map((t) => [`${t.x},${t.y}`, t])) });

describe("a flag that can fall before its regiments arrive", () => {
  beforeEach(() => void applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0));
  afterEach(() => resetClientRegiments());

  it("is ungarrisoned land beside an enemy, not beside a friend and not garrisoned", () => {
    expect(landIsExposed(world(tile(6, "barbarian-1")), tile(5, "me"))).toBe(true);
    expect(landIsExposed(world(tile(6, "friend"), tile(4, "me")), tile(5, "me"))).toBe(false);
    expect(landIsExposed(world(tile(6, "foe")), tile(5, "me", { ownershipState: "SETTLED" }))).toBe(false);
    resetClientRegiments();
    expect(landIsExposed(world(tile(6, "foe")), tile(5, "me"))).toBe(false);
  });

  it("stops warning once a regiment stands on it", () => {
    const muster = (count: number) => ({ muster: { ownerId: "me", amount: 0, mode: "HOLD", updatedAt: 0, regiments: Array.from({ length: count }, (_, i) => ({ id: `${i}`, homeX: 1, homeY: 1, size: 100 })) } }) as unknown as Partial<Tile>;
    const state = world(tile(6, "foe"));
    expect(exposedFlagNote(state, tile(5, "me", muster(0)))).toContain("can fall");
    // Playtest 2026-12-31: a parked regiment was attacked by the camp beside it, unwarned.
    expect(exposedFlagNote(state, tile(5, "me", muster(1)))).toContain("attack this regiment");
    expect(exposedFlagNote(state, tile(5, "me", muster(2)))).toBe("");
  });

  // Playtest 2026-12-29 (pt-oldphone): "I lost my flag twice doing exactly what the guide said."
  it("is not where the guide puts the first flag, unless there is nowhere else", () => {
    const mine = [tile(5, "me"), tile(4, "me"), tile(3, "me")];
    const state = world(...mine, tile(6, "barbarian-1"));
    const exposed = (t: Tile) => landIsExposed(state, t);
    expect(flagTilesToward(mine, "me", { x: 6, y: 5 }, exposed)).toEqual([{ x: 4, y: 5 }, { x: 3, y: 5 }]);
    expect(flagTilesToward(mine.slice(0, 1), "me", { x: 6, y: 5 }, exposed)).toEqual([{ x: 5, y: 5 }]);
  });
});
