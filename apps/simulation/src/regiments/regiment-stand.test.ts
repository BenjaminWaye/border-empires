import { FRONTIER_ATTACK_MUSTER_COST, applyOddsScale } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { attackCombatFor, type AttackCombatContext } from "../runtime-attack-combat/runtime-attack-combat.js";
import { regimentStandMultiplier } from "./regiment-stand.js";

const held = (sizes: number[]): DomainTileState =>
  ({ x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", muster: { ownerId: "me", amount: 200, mode: "MARCH", regiments: sizes.map((size, i) => ({ id: `r${i}`, homeX: 0, homeY: 0, size })) } }) as unknown as DomainTileState;

describe("an army struck by Insurgents", () => {
  it("counts with its whole strength, and only against them", () => {
    const base = FRONTIER_ATTACK_MUSTER_COST;
    expect(regimentStandMultiplier("barbarian-1", held([100, 100]), base)).toBeGreaterThan(regimentStandMultiplier("barbarian-1", held([100]), base));
    expect(regimentStandMultiplier("barbarian-1", held([]), base)).toBe(1);
    expect(regimentStandMultiplier("rival", held([100, 100]), base)).toBe(1);
  });

  // Six-player playtest 2027-01-01 (pt-grandparent): both regiments fell to a 50% roll beside the camp they marched on.
  it("is no coin flip for two full regiments", () => {
    const ctx = { players: new Map(), tiles: new Map([["5,5", held([100, 100])]]), musterTilesByOwner: new Map([["me", new Set(["5,5"])]]), musterReservedByKey: new Map(), now: () => 1_000 } as unknown as AttackCombatContext;
    const attack = { playerId: "barbarian-1", originKey: "6,5", originX: 6, originY: 5, targetKey: "5,5", targetX: 5, targetY: 5, manpowerCost: 0 } as Parameters<typeof attackCombatFor>[1];
    const combat = attackCombatFor(ctx, attack, held([100, 100]), { sides: { defenderOwnerId: "me" } as never, outpostMult: 1 });
    expect(applyOddsScale(0.5, combat.oddsScale)).toBeLessThan(0.1);
  });
});
