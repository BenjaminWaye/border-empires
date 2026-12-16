import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { fireSiegeForLaunchedAttacks, liveSiegeAttacks, SIEGE_LAUNCH_MEMORY_MS } from "./client-siege-live-attacks.js";
import { createInitialSiegeBombardmentState } from "../client-state/client-state-siege-bombardment-defaults.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

const towerTile = (x: number, y: number, ownerId: string): Tile => ({
  x,
  y,
  terrain: "LAND",
  ownerId,
  ownershipState: "SETTLED",
  siegeBattery: { ownerId, status: "active", variant: "SIEGE_TOWER" }
});

// An undefended rival FRONTIER tile: the sim sends no battle broadcast for it.
const frontierTile = (x: number, y: number, ownerId: string): Tile => ({ x, y, terrain: "LAND", ownerId, ownershipState: "FRONTIER" });

type CaptureState = { startAt: number; resolvesAt: number; target: { x: number; y: number }; origin?: { x: number; y: number }; actionType?: "EXPAND" | "ATTACK" };

const stateWith = (tiles: Tile[], capture?: CaptureState) => ({
  me: "me",
  tiles: new Map(tiles.map((tile) => [keyFor(tile.x, tile.y), tile])),
  capture,
  incomingAttacksByTile: new Map<string, { attackerName: string; resolvesAt: number; attackerId?: string; fromX?: number; fromY?: number; transitEndsAt?: number }>(),
  outgoingMusterAttacksByTile: new Map<string, { originX: number; originY: number; targetX: number; targetY: number; resolvesAt: number; transitEndsAt?: number; isExpand?: boolean }>(),
  ...createInitialSiegeBombardmentState()
});

const attackOn = (x: number, y: number, resolvesAt = 5_000): CaptureState =>
  ({ startAt: 0, resolvesAt, target: { x, y }, origin: { x: x - 1, y }, actionType: "ATTACK" });

describe("fireSiegeForLaunchedAttacks", () => {
  // Regression (2026-12-15 player report): attacking inside a Siege Tower's
  // range, the tower never turned or fired; it only fired on a resolved
  // clash broadcast, which an attack on undefended FRONTIER never gets.
  it("fires the attacker's in-range Siege Tower as soon as the attack launches", () => {
    const state = stateWith([towerTile(10, 10, "me"), frontierTile(13, 11, "rival")], attackOn(13, 11));
    fireSiegeForLaunchedAttacks(state, 100, 1_000);
    expect(state.siegeAimOverrides.get("10,10")).toMatchObject({ targetX: 13, targetY: 11 });
    expect(state.siegeBombardFxQueue).toHaveLength(1);
    expect(state.siegeBombardFxQueue[0]).toMatchObject({ x: 13, y: 11, fromX: 10, fromY: 10, tier: "SIEGE_TOWER" });
  });

  it("fires once per attack, not every frame", () => {
    const state = stateWith([towerTile(10, 10, "me")], attackOn(13, 11));
    fireSiegeForLaunchedAttacks(state, 100, 1_000);
    fireSiegeForLaunchedAttacks(state, 116, 1_016);
    fireSiegeForLaunchedAttacks(state, 2_000, 3_000);
    expect(state.siegeBombardFxQueue).toHaveLength(1);
    expect(state.siegeFiredAttacks.get("13,11")).toBe(5_000);
  });

  it("does nothing for an attack outside every siege structure's range", () => {
    const state = stateWith([towerTile(10, 10, "me")], attackOn(16, 10));
    fireSiegeForLaunchedAttacks(state, 100, 1_000);
    expect(state.siegeBombardFxQueue).toHaveLength(0);
    expect(state.siegeAimOverrides.size).toBe(0);
  });

  it("fires the rival's tower for an attack incoming on my tile, but not while their company is still marching", () => {
    const state = stateWith([towerTile(10, 10, "rival")]);
    state.incomingAttacksByTile.set("12,10", { attackerName: "Rival", attackerId: "rival", resolvesAt: 9_000, transitEndsAt: 4_000 });
    fireSiegeForLaunchedAttacks(state, 100, 1_000);
    expect(state.siegeBombardFxQueue).toHaveLength(0);
    fireSiegeForLaunchedAttacks(state, 3_200, 4_100);
    expect(state.siegeBombardFxQueue[0]).toMatchObject({ x: 12, y: 10, fromX: 10, fromY: 10 });
  });

  it("forgets a fired attack once its countdown is long over", () => {
    const state = stateWith([towerTile(10, 10, "me")], attackOn(13, 11));
    fireSiegeForLaunchedAttacks(state, 100, 1_000);
    state.capture = undefined;
    fireSiegeForLaunchedAttacks(state, 100, 5_000 + SIEGE_LAUNCH_MEMORY_MS - 1);
    expect(state.siegeFiredAttacks.has("13,11")).toBe(true);
    fireSiegeForLaunchedAttacks(state, 100, 5_000 + SIEGE_LAUNCH_MEMORY_MS + 1);
    expect(state.siegeFiredAttacks.size).toBe(0);
  });
});

describe("liveSiegeAttacks", () => {
  it("skips EXPAND claims and muster EXPANDs", () => {
    const state = stateWith([], { ...attackOn(3, 3), actionType: "EXPAND" });
    state.outgoingMusterAttacksByTile.set("5,5", { originX: 4, originY: 5, targetX: 5, targetY: 5, resolvesAt: 9_000, isExpand: true });
    state.outgoingMusterAttacksByTile.set("6,6", { originX: 5, originY: 6, targetX: 6, targetY: 6, resolvesAt: 9_000 });
    expect(liveSiegeAttacks(state, keyFor, 1_000).map((attack) => attack.key)).toEqual(["6,6"]);
  });
});
