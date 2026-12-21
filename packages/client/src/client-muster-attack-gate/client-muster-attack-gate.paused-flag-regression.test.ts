import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import { createInitialState } from "../client-state/client-state.js";
import { parkOrReuseMusterFlagForAttack } from "./client-muster-attack-gate.js";
import type { Tile } from "../client-types.js";

// Review of #3362: a flag that finished its march (awaitingOrders) or stopped short (marchStopped) has its refill
// paused on the server. Launch Attack reused it and queued the attack to wait for it to fill, so the attack sat at
// "Mustering" and timed out after 5 minutes. Reusing a paused flag now sends it Stay, which resumes the fill.
const tile = (overrides: Partial<Tile>): Tile => ({ x: 0, y: 0, terrain: "LAND", fogged: false, ...overrides });

const reuse = (muster: NonNullable<Tile["muster"]>) => {
  const state = createInitialState();
  state.me = "me";
  state.tiles.set("17,0", tile({ x: 17, ownerId: "me", ownershipState: "SETTLED", muster }));
  const sendGameMessage = vi.fn(() => true);
  const deps = { keyFor: (x: number, y: number) => `${x},${y}`, sendSetMuster: vi.fn(), pushFeed: vi.fn(), renderHud: vi.fn(), sendGameMessage };
  parkOrReuseMusterFlagForAttack(state, { from: tile({ x: 20, ownerId: "me" }), to: tile({ x: 21, ownerId: "enemy" }), closest: undefined }, deps);
  return { state, sendGameMessage, deps };
};
const stay = { type: "SET_MUSTER", x: 17, y: 0, mode: "HOLD", focus: "NONE" };

describe("Launch Attack reusing a paused flag", () => {
  it("sends Stay to a flag awaiting orders, so it fills for the queued attack", () => {
    const { state, sendGameMessage, deps } = reuse({ ownerId: "me", amount: 1, mode: "HOLD", updatedAt: Date.now(), awaitingOrders: { at: 1 } });
    expect(state.pendingMusterAttacks[0]).toMatchObject({ musterTileKey: "17,0" });
    expect(sendGameMessage).toHaveBeenCalledWith(stay);
    expect(deps.sendSetMuster).not.toHaveBeenCalled();
  });

  it("sends Stay to a flag whose march stopped short", () => {
    const { sendGameMessage } = reuse({ ownerId: "me", amount: 1, mode: "HOLD", updatedAt: Date.now(), marchStopped: { x: 30, y: 0, at: 1 } });
    expect(sendGameMessage).toHaveBeenCalledWith(stay);
  });

  it("leaves a filling flag's orders alone", () => {
    const { sendGameMessage } = reuse({ ownerId: "me", amount: 1, mode: "HOLD", updatedAt: Date.now() });
    expect(sendGameMessage).not.toHaveBeenCalledWith(stay);
  });
});
