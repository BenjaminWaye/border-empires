import { describe, expect, it } from "vitest";
import { triggerSiegeBombardmentForNewBattle, SIEGE_AIM_DURATION_MS } from "./client-siege-bombardment.js";
import type { Tile } from "../client-types.js";
import type { SiegeBombardFxCast } from "../client-state/client-state-siege-bombardment-defaults.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const wrap = (value: number): number => value;

const siegeBatteryTile = (x: number, y: number, ownerId: string): Tile => ({
  x,
  y,
  terrain: "LAND",
  ownerId,
  ownershipState: "SETTLED",
  siegeBattery: { ownerId, status: "active" }
});

const battle = { attackerOwnerId: "attacker", targetX: 5, targetY: 4 };

describe("triggerSiegeBombardmentForNewBattle", () => {
  it("aims the nearest attacker-owned battery and queues the purple bombard FX", () => {
    const battery = siegeBatteryTile(5, 5, "attacker");
    const fortDeps = { tiles: new Map<string, Tile>([[keyFor(battery.x, battery.y), battery]]), keyFor, wrapX: wrap, wrapY: wrap };
    const state = { siegeAimOverrides: new Map<string, { targetX: number; targetY: number; expiresAt: number }>(), siegeBombardFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }> };

    triggerSiegeBombardmentForNewBattle(state, fortDeps, battle, 1000);

    expect(state.siegeAimOverrides.get(keyFor(5, 5))).toEqual({ targetX: 5, targetY: 4, expiresAt: 1000 + SIEGE_AIM_DURATION_MS });
    expect(state.siegeBombardFxQueue).toHaveLength(1);
    expect(state.siegeBombardFxQueue[0]).toMatchObject({ x: 5, y: 4 });
  });

  it("queues the firing structure's tile and tier so renderers can stage the shot from it", () => {
    const tower = { ...siegeBatteryTile(7, 6, "attacker"), siegeBattery: { ownerId: "attacker", status: "active" as const, variant: "DREAD_TOWER" as const } };
    const battery = siegeBatteryTile(2, 4, "attacker");
    const state = { siegeAimOverrides: new Map<string, { targetX: number; targetY: number; expiresAt: number }>(), siegeBombardFxQueue: [] as SiegeBombardFxCast[] };

    triggerSiegeBombardmentForNewBattle(state, { tiles: new Map<string, Tile>([[keyFor(7, 6), tower]]), keyFor, wrapX: wrap, wrapY: wrap }, battle, 1000);
    triggerSiegeBombardmentForNewBattle(state, { tiles: new Map<string, Tile>([[keyFor(2, 4), battery]]), keyFor, wrapX: wrap, wrapY: wrap }, battle, 1000);

    expect(state.siegeBombardFxQueue[0]).toMatchObject({ x: 5, y: 4, fromX: 7, fromY: 6, tier: "DREAD_TOWER" });
    // A battery without an explicit variant is the base tier.
    expect(state.siegeBombardFxQueue[1]).toMatchObject({ x: 5, y: 4, fromX: 2, fromY: 4, tier: "SIEGE_BATTERY" });
  });

  it("no-ops when no attacker-owned siege structure is in range", () => {
    const fortDeps = { tiles: new Map<string, Tile>(), keyFor, wrapX: wrap, wrapY: wrap };
    const state = { siegeAimOverrides: new Map<string, { targetX: number; targetY: number; expiresAt: number }>(), siegeBombardFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }> };

    triggerSiegeBombardmentForNewBattle(state, fortDeps, battle, 1000);

    expect(state.siegeAimOverrides.size).toBe(0);
    expect(state.siegeBombardFxQueue).toHaveLength(0);
  });

  it.each([
    ["under construction", { ...siegeBatteryTile(5, 5, "attacker"), siegeBattery: { ownerId: "attacker", status: "under_construction" as const } }],
    ["being removed", { ...siegeBatteryTile(5, 5, "attacker"), siegeBattery: { ownerId: "attacker", status: "removing" as const } }],
    ["on a tile the attacker no longer owns", { ...siegeBatteryTile(5, 5, "attacker"), ownerId: "someone-else" }],
    ["one tile past siege range", siegeBatteryTile(5, 10, "attacker")]
  ])("does not fire for a battery %s", (_label, battery: Tile) => {
    const fortDeps = { tiles: new Map<string, Tile>([[keyFor(battery.x, battery.y), battery]]), keyFor, wrapX: wrap, wrapY: wrap };
    const state = { siegeAimOverrides: new Map<string, { targetX: number; targetY: number; expiresAt: number }>(), siegeBombardFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }> };

    triggerSiegeBombardmentForNewBattle(state, fortDeps, battle, 1000);

    expect(state.siegeAimOverrides.size).toBe(0);
    expect(state.siegeBombardFxQueue).toHaveLength(0);
  });

  it("fires for an active battery at the edge of siege range", () => {
    const battery = siegeBatteryTile(10, 9, "attacker");
    const fortDeps = { tiles: new Map<string, Tile>([[keyFor(battery.x, battery.y), battery]]), keyFor, wrapX: wrap, wrapY: wrap };
    const state = { siegeAimOverrides: new Map<string, { targetX: number; targetY: number; expiresAt: number }>(), siegeBombardFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }> };

    triggerSiegeBombardmentForNewBattle(state, fortDeps, battle, 1000);

    expect(state.siegeBombardFxQueue).toHaveLength(1);
  });

  it("retargets to the most recent battle when a battery is in range of two", () => {
    const battery = siegeBatteryTile(5, 5, "attacker");
    const fortDeps = { tiles: new Map<string, Tile>([[keyFor(battery.x, battery.y), battery]]), keyFor, wrapX: wrap, wrapY: wrap };
    const state = { siegeAimOverrides: new Map<string, { targetX: number; targetY: number; expiresAt: number }>(), siegeBombardFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }> };

    triggerSiegeBombardmentForNewBattle(state, fortDeps, { attackerOwnerId: "attacker", targetX: 4, targetY: 5 }, 1000);
    triggerSiegeBombardmentForNewBattle(state, fortDeps, { attackerOwnerId: "attacker", targetX: 6, targetY: 5 }, 1000);

    expect(state.siegeAimOverrides.size).toBe(1);
    expect(state.siegeAimOverrides.get(keyFor(5, 5))).toMatchObject({ targetX: 6, targetY: 5 });
    expect(state.siegeBombardFxQueue).toHaveLength(2);
  });

  it("prunes expired overrides so the map doesn't grow unbounded", () => {
    const batteryA = siegeBatteryTile(5, 5, "attacker");
    const batteryB = siegeBatteryTile(50, 50, "attacker");
    const fortDeps = {
      tiles: new Map<string, Tile>([
        [keyFor(batteryA.x, batteryA.y), batteryA],
        [keyFor(batteryB.x, batteryB.y), batteryB]
      ]),
      keyFor,
      wrapX: wrap,
      wrapY: wrap
    };
    const state = { siegeAimOverrides: new Map<string, { targetX: number; targetY: number; expiresAt: number }>(), siegeBombardFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }> };

    triggerSiegeBombardmentForNewBattle(state, fortDeps, { attackerOwnerId: "attacker", targetX: 4, targetY: 5 }, 1000);
    triggerSiegeBombardmentForNewBattle(state, fortDeps, { attackerOwnerId: "attacker", targetX: 51, targetY: 50 }, 1000 + SIEGE_AIM_DURATION_MS + 1);

    expect(state.siegeAimOverrides.size).toBe(1);
    expect(state.siegeAimOverrides.has(keyFor(50, 50))).toBe(true);
  });
});
