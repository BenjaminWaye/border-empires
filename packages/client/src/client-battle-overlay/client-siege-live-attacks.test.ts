import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { fireSiegeForLaunchedAttacks, liveSiegeAttacks, siegeAlreadyFiredAtLaunch, SIEGE_LAUNCH_MEMORY_MS } from "./client-siege-live-attacks.js";
import { createInitialSiegeBombardmentState } from "../client-state/client-state-siege-bombardment-defaults.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

const towerTile = (x: number, y: number, ownerId: string, variant: "SIEGE_BATTERY" | "SIEGE_TOWER" | "DREAD_TOWER" = "SIEGE_TOWER"): Tile => ({
  x,
  y,
  terrain: "LAND",
  ownerId,
  ownershipState: "SETTLED",
  siegeBattery: { ownerId, status: "active", variant }
});

// An undefended rival FRONTIER tile: the sim sends no battle broadcast for it.
const frontierTile = (x: number, y: number, ownerId: string): Tile => ({ x, y, terrain: "LAND", ownerId, ownershipState: "FRONTIER" });

type CaptureState = { startAt: number; resolvesAt: number; target: { x: number; y: number }; origin?: { x: number; y: number }; actionType?: "EXPAND" | "ATTACK" };

const stateWith = (tiles: Tile[], capture?: CaptureState) => ({
  me: "me",
  actionAcceptedAck: true,
  dormantStructures: [] as Array<{ key: string; resources: never[] }>,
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
    expect(state.siegeFiredAttacks.get("13,11")).toMatchObject({ id: "capture:0", attackerOwnerId: "me" });
  });

  // Review of #3328: ACTION_ACCEPTED (then COMBAT_START) replace the optimistic
  // resolvesAt, which made the tower fire a second time.
  it("doesn't fire again when the server moves the attack's resolvesAt", () => {
    const state = stateWith([towerTile(10, 10, "me")], attackOn(13, 11, 4_000));
    fireSiegeForLaunchedAttacks(state, 100, 1_000);
    state.capture = attackOn(13, 11, 5_200);
    fireSiegeForLaunchedAttacks(state, 200, 1_100);
    state.capture = attackOn(13, 11, 5_150);
    fireSiegeForLaunchedAttacks(state, 300, 1_200);
    expect(state.siegeBombardFxQueue).toHaveLength(1);
  });

  // Review of #3328: the optimistic capture fired the tower before the server
  // had accepted (or rejected) the attack.
  it("waits for the server to accept a manual attack", () => {
    const state = { ...stateWith([towerTile(10, 10, "me")], attackOn(13, 11)), actionAcceptedAck: false };
    fireSiegeForLaunchedAttacks(state, 100, 1_000);
    expect(state.siegeBombardFxQueue).toHaveLength(0);
    state.actionAcceptedAck = true;
    fireSiegeForLaunchedAttacks(state, 200, 1_100);
    expect(state.siegeBombardFxQueue).toHaveLength(1);
  });

  it("doesn't fire a dormant engine, which boosts nothing", () => {
    const state = stateWith([towerTile(10, 10, "me")], attackOn(13, 11));
    state.dormantStructures = [{ key: "10,10:siegeBattery", resources: [] }];
    fireSiegeForLaunchedAttacks(state, 100, 1_000);
    expect(state.siegeBombardFxQueue).toHaveLength(0);
    expect(state.siegeFiredAttacks.size).toBe(0);
  });

  // Owner decision 2026-12-16: Battery 5, Tower 6, Dread Tower 7.
  it("fires each tier out to its own range", () => {
    const battery = stateWith([towerTile(10, 10, "me", "SIEGE_BATTERY")], attackOn(16, 10));
    fireSiegeForLaunchedAttacks(battery, 100, 1_000);
    expect(battery.siegeBombardFxQueue).toHaveLength(0);
    const tower = stateWith([towerTile(10, 10, "me", "SIEGE_TOWER")], attackOn(16, 10));
    fireSiegeForLaunchedAttacks(tower, 100, 1_000);
    expect(tower.siegeBombardFxQueue).toHaveLength(1);
    const dread = stateWith([towerTile(10, 10, "me", "DREAD_TOWER")], attackOn(17, 3));
    fireSiegeForLaunchedAttacks(dread, 100, 1_000);
    expect(dread.siegeBombardFxQueue[0]).toMatchObject({ fromX: 10, fromY: 10, tier: "DREAD_TOWER" });
  });

  it("does nothing for an attack outside every siege structure's range, and remembers nothing", () => {
    const state = stateWith([towerTile(10, 10, "me")], attackOn(17, 10));
    fireSiegeForLaunchedAttacks(state, 100, 1_000);
    expect(state.siegeBombardFxQueue).toHaveLength(0);
    expect(state.siegeAimOverrides.size).toBe(0);
    expect(state.siegeFiredAttacks.size).toBe(0);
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

// Review of #3328: the resolution skip ignored who was attacking, so a
// different battle on the same tile lost its shot.
describe("siegeAlreadyFiredAtLaunch", () => {
  it("skips only the same attacker's battle, once", () => {
    const state = stateWith([towerTile(10, 10, "me")], attackOn(13, 11));
    fireSiegeForLaunchedAttacks(state, 100, 1_000);
    expect(siegeAlreadyFiredAtLaunch(state, "13,11", "rival")).toBe(false);
    expect(siegeAlreadyFiredAtLaunch(state, "13,11", "me")).toBe(true);
    expect(siegeAlreadyFiredAtLaunch(state, "13,11", "me")).toBe(false);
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
