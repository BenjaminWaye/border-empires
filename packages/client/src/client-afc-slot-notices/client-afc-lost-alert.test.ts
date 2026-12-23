import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { announceLostAfcs, lostAfcTitle } from "./client-afc-lost-alert.js";
import { AFC_REPLACEMENT_MESSAGE } from "./client-afc-slot-notices.js";

const afcTile = (x: number, ownerId: string): Tile =>
  ({ x, y: 2, terrain: "LAND", ownerId, ownershipState: "SETTLED", afc: { ownerId, status: "active" } }) as Tile;

describe("lost AFC alert", () => {
  // Regression (Run 7): a captured AFC reached the player only as a feed line, read as ordinary lost ground.
  it("puts \"Lost your AFC at (x, y)\" on the card", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("1,2", afcTile(1, "enemy"));
    state.tiles.set("3,2", afcTile(3, "p1"));
    const pushFeed = vi.fn();
    announceLostAfcs(state, ["1,2", "3,2"], pushFeed);
    expect(state.captureAlert).toMatchObject({ title: "Lost your AFC at (1, 2)", tone: "error", focusX: 1, focusY: 2 });
    // Stays on record after the card expires.
    expect(pushFeed).toHaveBeenCalledWith("Lost your AFC at (1, 2).", "combat", "warn");
  });

  it("tells the player a last AFC can be rebuilt", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("1,2", afcTile(1, "enemy"));
    state.tiles.set("5,5", { x: 5, y: 5, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED" } as Tile);
    const pushFeed = vi.fn();
    announceLostAfcs(state, ["1,2"], pushFeed);
    expect(state.captureAlert).toMatchObject({ detail: AFC_REPLACEMENT_MESSAGE });
    expect(AFC_REPLACEMENT_MESSAGE).toContain("costs 20 coin");
    expect(AFC_REPLACEMENT_MESSAGE).not.toContain("free");
    // The feed line keeps the coordinates.
    expect(pushFeed).toHaveBeenCalledWith(`Lost your AFC at (1, 2). ${AFC_REPLACEMENT_MESSAGE}`, "combat", "warn");
  });

  it("promises no rebuild when no land is left to build on", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("1,2", afcTile(1, "enemy"));
    announceLostAfcs(state, ["1,2"], vi.fn());
    expect(state.captureAlert).toMatchObject({ title: "Lost your AFC at (1, 2)", detail: "" });
  });

  it("lists several lost AFCs, and the first plus a count past three", () => {
    expect(lostAfcTitle([{ x: 1, y: 2 }, { x: 3, y: 4 }])).toBe("Lost your AFCs at (1, 2), (3, 4)");
    expect(lostAfcTitle([{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }, { x: 7, y: 8 }])).toBe("Lost your AFCs at (1, 2) and 3 more");
  });

  it("says nothing while every AFC is still held", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("3,2", afcTile(3, "p1"));
    announceLostAfcs(state, ["3,2"], vi.fn());
    expect(state.captureAlert).toBeUndefined();
  });
});
