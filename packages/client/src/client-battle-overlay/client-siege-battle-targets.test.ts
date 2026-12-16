import { describe, expect, it } from "vitest";
import { siegeTowerBattleTargetFor } from "./client-siege-battle-targets.js";
import type { ActiveBattleOverlay } from "./client-battle-overlay.js";
import type { Tile } from "../client-types.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

const towerTile = (x: number, y: number, ownerId: string, status: "active" | "under_construction" = "active"): Tile => ({
  x,
  y,
  terrain: "LAND",
  ownerId,
  ownershipState: "SETTLED",
  siegeBattery: { ownerId, status, variant: "SIEGE_TOWER" }
});

const battleAt = (targetX: number, targetY: number, attackerOwnerId: string, startAt: number): ActiveBattleOverlay =>
  ({ originX: targetX - 1, originY: targetY, targetX, targetY, attackerOwnerId, defenderOwnerId: "defender", attackerWon: true, startAt, clashAt: startAt, endAt: startAt + 5000, fromSkirmish: false }) as ActiveBattleOverlay;

const stateWith = (tiles: Tile[], battles: ActiveBattleOverlay[]) => ({
  tiles: new Map(tiles.map((tile) => [keyFor(tile.x, tile.y), tile])),
  activeBattles: new Map(battles.map((battle) => [keyFor(battle.targetX, battle.targetY), battle]))
});

describe("siegeTowerBattleTargetFor", () => {
  it("aims at the latest battle its owner is attacking within siege range", () => {
    const state = stateWith([towerTile(10, 10, "me")], [battleAt(12, 10, "me", 100), battleAt(10, 13, "me", 200)]);
    expect(siegeTowerBattleTargetFor(state, keyFor, 10, 10)).toEqual({ x: 10, y: 13 });
  });

  it("ignores battles fought by someone else, even the most recent one", () => {
    const state = stateWith([towerTile(10, 10, "ai-1")], [battleAt(12, 10, "me", 100)]);
    expect(siegeTowerBattleTargetFor(state, keyFor, 10, 10)).toBeUndefined();
  });

  it("ignores battles out of siege range", () => {
    const state = stateWith([towerTile(10, 10, "me")], [battleAt(17, 10, "me", 100)]);
    expect(siegeTowerBattleTargetFor(state, keyFor, 10, 10)).toBeUndefined();
  });

  // Regression (2026-12-15 player report): a tower sat still for the whole
  // countdown of an attack inside its range, because it only looked at
  // resolved battles.
  it("aims at its owner's in-flight attack in range before it resolves", () => {
    const state = {
      ...stateWith([towerTile(10, 10, "me")], [battleAt(12, 10, "me", 100)]),
      me: "me",
      actionAcceptedAck: true,
      capture: { startAt: 0, resolvesAt: 5_000, target: { x: 13, y: 12 }, origin: { x: 12, y: 12 }, actionType: "ATTACK" as const },
      incomingAttacksByTile: new Map(),
      outgoingMusterAttacksByTile: new Map()
    };
    expect(siegeTowerBattleTargetFor(state, keyFor, 10, 10, 1_000)).toEqual({ x: 13, y: 12 });
    // Once the countdown is over it falls back to resolved battles.
    expect(siegeTowerBattleTargetFor(state, keyFor, 10, 10, 6_000)).toEqual({ x: 12, y: 10 });
  });

  it("aims out to its own tier's range: 6 tiles for a Siege Tower", () => {
    expect(siegeTowerBattleTargetFor(stateWith([towerTile(10, 10, "me")], [battleAt(16, 10, "me", 100)]), keyFor, 10, 10)).toEqual({ x: 16, y: 10 });
    expect(siegeTowerBattleTargetFor(stateWith([towerTile(10, 10, "me")], [battleAt(17, 10, "me", 100)]), keyFor, 10, 10)).toBeUndefined();
  });

  it("stays idle while the tower is still being built", () => {
    const state = stateWith([towerTile(10, 10, "me", "under_construction")], [battleAt(12, 10, "me", 100)]);
    expect(siegeTowerBattleTargetFor(state, keyFor, 10, 10)).toBeUndefined();
  });
});
