import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { marchingFlagsAmong, announceEndedMarches } from "../client-march-summary/client-march-summary.js";
import { newMarchTally, talliesFor } from "../client-march-summary/client-march-tally.js";
import { claimAwaitedMarchStrikes, trackMarchStrikeStart } from "../client-march-summary/client-march-strike-flags.js";
import { followMovedFlags, withoutOwnFlagGlimpses } from "./client-march-follow.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const muster = (extra = {}) => ({ ownerId: "me", amount: 200, mode: "MARCH" as const, targetX: 14, targetY: 10, updatedAt: 1, ...extra });
const world = () => {
  const tiles = new Map<string, Tile>([
    ["10,10", { x: 10, y: 10, terrain: "LAND", ownerId: "me", muster: muster() } as Tile],
    ["11,10", { x: 11, y: 10, terrain: "LAND", ownerId: "me" } as Tile]
  ]);
  return {
    me: "me", joinSeasonId: "s1", tiles, selected: { x: 10, y: 10 } as { x: number; y: number } | undefined, feed: [] as unknown[],
    pendingMusterAttacks: [{ musterTileKey: "10,10", targetX: 12, targetY: 10, fromX: 11, fromY: 10, queuedAt: 0 }] as never,
    tileActionMenu: { visible: true, currentTileKey: "10,10" }
  };
};
const updates = [{ x: 11, y: 10 }, { x: 10, y: 10 }];
/** The server's update: the flag on its new tile, the old one empty. */
const move = (state: ReturnType<typeof world>, extra = {}): void => {
  state.tiles.set("11,10", { ...state.tiles.get("11,10")!, muster: muster({ movedFrom: { x: 10, y: 10, at: 5 }, ...extra }) });
  const { muster: _gone, ...left } = state.tiles.get("10,10")!;
  state.tiles.set("10,10", left as Tile);
};

describe("a flag that moved with its army", () => {
  it("takes its open window, its waiting attacks and its march's tally along", () => {
    const state = world();
    const tally = newMarchTally(14, 10);
    talliesFor(state).set("10,10", tally);
    trackMarchStrikeStart(state, { commandId: "territory-auto:muster-march:1", musterOrigin: { x: 10, y: 10 }, target: { x: 11, y: 11 }, resolvesAt: 100, serverNow: 0 }, 0);
    const before = marchingFlagsAmong(state, ["11,10", "10,10"]);
    move(state);
    followMovedFlags(state, updates, before, keyFor);
    expect(state.tileActionMenu.currentTileKey).toBe("11,10");
    expect(state.selected).toEqual({ x: 11, y: 10 });
    expect((state.pendingMusterAttacks as { musterTileKey: string }[])[0]!.musterTileKey).toBe("11,10");
    expect(talliesFor(state).get("11,10")).toBe(tally);
    expect(claimAwaitedMarchStrikes(state, "11,10", 0)).toEqual(["territory-auto:muster-march:1"]);
    // The march goes on: nothing is announced, and the tally stays.
    announceEndedMarches(state as never, before, 10);
    expect(state.feed).toEqual([]);
    expect(talliesFor(state).get("11,10")).toBe(tally);
  });

  it("leaves another tile's window alone, and moves nothing twice", () => {
    const state = world();
    state.tileActionMenu.currentTileKey = "30,30";
    state.selected = { x: 30, y: 30 };
    const before = marchingFlagsAmong(state, ["11,10", "10,10"]);
    move(state);
    followMovedFlags(state, updates, before, keyFor);
    expect(state.selected).toEqual({ x: 30, y: 30 });
    // A later status update still names the tile it left; the player has opened that one since.
    state.tileActionMenu.currentTileKey = "10,10";
    followMovedFlags(state, [{ x: 11, y: 10 }], marchingFlagsAmong(state, ["11,10"]), keyFor);
    expect(state.tileActionMenu.currentTileKey).toBe("10,10");
  });

  // The bare "a flag stands here" everyone gets emptied the player's own flag until the next full update.
  it("ignores the bare notice of a flag of our own, and keeps a rival's", () => {
    const bare = (ownerId: string) => ({ x: 1, y: 1, musterJson: JSON.stringify({ ownerId, mode: "MARCH", amount: 0, updatedAt: 1, glimpse: true }) });
    const full = { x: 2, y: 2, musterJson: JSON.stringify(muster()) };
    const cleared = { x: 3, y: 3, musterJson: "" };
    expect(withoutOwnFlagGlimpses([bare("me"), bare("rival"), full, cleared], "me")).toEqual([{ x: 1, y: 1 }, bare("rival"), full, cleared]);
  });
});
