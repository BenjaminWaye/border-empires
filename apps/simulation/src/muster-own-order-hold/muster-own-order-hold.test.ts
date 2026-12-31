import { describe, expect, it, vi } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { OWN_ORDER_HOLD_MS, noteUnfundedAttack } from "./muster-own-order-hold.js";
import { TERRITORY_AUTO_SESSION_PREFIX } from "../runtime-types.js";

// Fast playtest run 4: a flag's own orders kept spending the manpower the player's direct attack was waiting for.
const setup = () => {
  const flag = (x: number): [string, DomainTileState] => [`${x},10`, { x, y: 10, terrain: "LAND", ownerId: "p", ownershipState: "SETTLED" }];
  return {
    now: () => 1_000,
    tiles: new Map([flag(10), flag(20), flag(21)]),
    musterTilesByOwner: new Map([["p", new Set(["10,10", "20,10", "21,10"])], ["ai-1", new Set(["10,10"])]]),
    musterAdvanceCooldowns: new Map([["20,10", 900_000]]),
    onMusterRemoteBlocked: vi.fn(),
    onMusterRemoteBlockedBarbarian: vi.fn()
  };
};
const from = { x: 10, y: 10 };

describe("noteUnfundedAttack", () => {
  it("holds the flags that could fund the player's own attack, and never shortens a longer wait", () => {
    const context = setup();
    noteUnfundedAttack(context, { sessionId: "s-1" }, { player: { id: "p" }, from, targetOwnerId: "r" });
    expect([...context.musterAdvanceCooldowns]).toEqual([["20,10", 900_000], ["10,10", 1_000 + OWN_ORDER_HOLD_MS]]);
    expect(context.onMusterRemoteBlocked).toHaveBeenCalledTimes(1);
  });

  it("holds nothing for automated attacks, AI Houses or Insurgents", () => {
    const context = setup();
    noteUnfundedAttack(context, { sessionId: `${TERRITORY_AUTO_SESSION_PREFIX}x` }, { player: { id: "p" }, from, targetOwnerId: "r" });
    noteUnfundedAttack(context, { sessionId: "s-1" }, { player: { id: "ai-1", isAi: true }, from, targetOwnerId: "r" });
    noteUnfundedAttack(context, { sessionId: "s-1" }, { player: { id: "barbarian-1" }, from, targetOwnerId: "r" });
    expect(context.musterAdvanceCooldowns.size).toBe(1);
    expect(context.onMusterRemoteBlockedBarbarian).toHaveBeenCalledTimes(1);
  });
});
