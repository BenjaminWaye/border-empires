import { afterEach, describe, expect, it } from "vitest";
import { noteCaptureHoldDeadline, resetCaptureHoldIndex } from "./client-capture-hold/client-capture-hold.js";
import { heldGroundBadges } from "./client-map-3d-capture-hold-badge.js";
import { createInitialState } from "./client-state/client-state.js";
import type { Tile } from "./client-types.js";

const NOW = 1_000_000;
const held = (state: ReturnType<typeof createInitialState>, x: number, ownerId: string, extra: Partial<Tile> = {}): void => {
  state.tiles.set(`${x},5`, { x, y: 5, terrain: "LAND", ownerId, ownershipState: "FRONTIER", captureHoldUntil: NOW + 41_200, ...extra } as Tile);
  noteCaptureHoldDeadline(`${x},5`, NOW + 41_200, NOW);
};

describe("badges over ground a rival just took", () => {
  afterEach(() => resetCaptureHoldIndex());

  it("marks a rival's fresh capture with the seconds its troops stay, never your own or one out of sight", () => {
    const state = createInitialState();
    state.me = "me";
    held(state, 5, "ai-1");
    held(state, 6, "me");
    held(state, 7, "ai-1", { fogged: true });
    expect(heldGroundBadges(state, NOW)).toEqual([{ x: 5, y: 5, ownerId: "ai-1", seconds: 42 }]);
    expect(heldGroundBadges(state, NOW + 42_000)).toEqual([]);
  });

  it("keeps to the twelve nearest the view", () => {
    const state = createInitialState();
    state.me = "me";
    state.camX = 30;
    state.camY = 5;
    for (let x = 10; x < 31; x += 1) held(state, x, "ai-1");
    const shown = heldGroundBadges(state, NOW).map((badge) => badge.x);
    expect(shown).toHaveLength(12);
    expect(shown[0]).toBe(30);
    expect(Math.min(...shown)).toBe(19);
  });
});
