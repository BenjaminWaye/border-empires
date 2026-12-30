import { expect, it } from "vitest";
import { MUSTER_FLAG_REQUEST_TIMEOUT_MS } from "../client-constants.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { dropStuckPendingMusterAttack, expireRefusedMusterFlags } from "./client-muster-attack-gate.js";

const deps = { pushFeed: () => {}, keyFor: (x: number, y: number) => `${x},${y}`, sendGameMessage: undefined };

// PR 3425 review: with a 30 s wait, a flag the server refused would hold its attack and a flag slot all that time.
it("ends the wait at once when the server says the flags are full, and only then", () => {
  const state = createInitialState();
  state.me = "me";
  state.tiles.set("9,0", { x: 9, y: 0, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 5 } } as unknown as Tile);
  const waiting = { targetX: 50, targetY: 0, fromX: 49, fromY: 0, musterTileKey: "49,0", musterRequestedAt: Date.now() };
  const standing = { targetX: 10, targetY: 0, fromX: 9, fromY: 0, musterTileKey: "9,0", musterRequestedAt: Date.now() };
  state.pendingMusterAttacks = [waiting, standing];
  expireRefusedMusterFlags(state, "MUSTER_INVALID");
  expect(dropStuckPendingMusterAttack(state, waiting, deps)).toBe(false);
  expireRefusedMusterFlags(state, "MUSTER_LIMIT");
  expect(Date.now() - waiting.musterRequestedAt).toBeGreaterThan(MUSTER_FLAG_REQUEST_TIMEOUT_MS);
  expect(dropStuckPendingMusterAttack(state, waiting, deps)).toBe(true);
  expect(dropStuckPendingMusterAttack(state, standing, deps)).toBe(false);
});
