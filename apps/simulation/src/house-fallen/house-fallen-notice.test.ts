// Playtest 2026-12: taking a rival's last land said nothing about the House being knocked out.
import { describe, expect, it, vi } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";
import { announceHouseFallen, HOUSE_FALLEN_REPEAT_MS, takenByTile } from "./house-fallen-notice.js";

const flush = async (): Promise<void> => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

const fallen = (seen: SimulationEvent[]): Array<{ to: string; payload: unknown }> =>
  seen.flatMap((event) =>
    event.eventType === "PLAYER_MESSAGE" && event.messageType === "HOUSE_FALLEN" ? [{ to: event.playerId, payload: JSON.parse(event.payloadJson) as unknown }] : []
  );

/** `me` at (6..9,10) with a big army beside `rival`'s only tile (10,10); open ground elsewhere. */
const fixture = (options: { rivalAi?: boolean; meAi?: boolean; rivalExtra?: Array<[number, number]> } = {}) => {
  let now = 1_000;
  const timers: Array<{ at: number; callback: () => void }> = [];
  const tiles: DomainTileState[] = [];
  for (let x = 5; x <= 35; x++) for (let y = 5; y <= 30; y++) {
    const mine = y === 10 && x >= 6 && x <= 9;
    const theirs = (x === 10 && y === 10) || (options.rivalExtra ?? []).some(([ex, ey]) => ex === x && ey === y);
    tiles.push({ x, y, terrain: "LAND", ...(mine || theirs ? { ownerId: mine ? "me" : "rival", ownershipState: "SETTLED" as const } : {}) });
  }
  tiles.find((tile) => tile.x === 9 && tile.y === 10)!.muster = { ownerId: "me", amount: 10_000, mode: "HOLD", updatedAt: 0 };
  const runtime = new SimulationRuntime({
    now: () => now,
    scheduleAfter: (delay, callback) => { if (delay === 0) callback(); else timers.push({ at: now + delay, callback }); },
    initialPlayers: new Map([
      ["me", buildPlayer("me", { isAi: options.meAi ?? false, points: 500, manpower: 10_000, waystationManpowerOverflow: 10_000, mods: { attack: 1000, defense: 1, income: 1, vision: 1 } })],
      ["rival", buildPlayer("rival", { isAi: options.rivalAi ?? false, points: 500, manpower: 100, landingReserveGranted: true })]
    ]),
    seedTiles: new Map(),
    initialState: { tiles, activeLocks: [] }
  });
  const seen = collectEvents(runtime);
  const attack = async (): Promise<void> => {
    runtime.submitCommand({ type: "ATTACK", commandId: "attack-1", playerId: "me", sessionId: "s", clientSeq: 1, issuedAt: now, payloadJson: JSON.stringify({ fromX: 9, fromY: 10, toX: 10, toY: 10 }) });
    await flush();
    const lock = runtime.exportSnapshotSections().initialState.activeLocks.find((candidate) => candidate.commandId === "attack-1");
    expect(lock).toBeDefined();
    now = lock!.resolvesAt;
    for (const task of timers.splice(0)) { if (task.at <= now) task.callback(); else timers.push(task); }
    await flush();
    expect(seen).toContainEqual(expect.objectContaining({ eventType: "COMBAT_RESOLVED", attackerWon: true }));
  };
  return { runtime, seen, attack };
};

describe("HOUSE_FALLEN", () => {
  it.each([{ rivalAi: false }, { rivalAi: true }])("tells the captor once, the same way for every House ($rivalAi)", async ({ rivalAi }) => {
    const { seen, attack } = fixture({ rivalAi });
    await attack();
    expect(fallen(seen)).toEqual([{ to: "me", payload: { type: "HOUSE_FALLEN", fallenPlayerId: "rival", x: 10, y: 10 } }]);
  });

  it("says nothing while the House still holds land", async () => {
    const { seen, attack } = fixture({ rivalExtra: [[25, 25]] });
    await attack();
    expect(fallen(seen)).toEqual([]);
  });

  it("sends nothing to an AI captor", async () => {
    const { seen, attack } = fixture({ meAi: true });
    await attack();
    expect(fallen(seen)).toEqual([]);
  });

  it("names the attacker whose Aether Lance cleared the last settled tile", async () => {
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      seedTiles: new Map(),
      initialPlayers: new Map([
        ["me", buildPlayer("me", { points: 5_000, manpower: 10_000, techIds: new Set<string>(["crystal-lattices"]), strategicResources: { CRYSTAL: 500 } })],
        ["rival", buildPlayer("rival", { points: 5_000, manpower: 100 })]
      ]),
      initialState: {
        tiles: [
          { x: 0, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", observatory: { ownerId: "me", status: "active" } },
          { x: 20, y: 20, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", resource: "GEMS" },
          { x: 5, y: 0, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED" },
          { x: 6, y: 0, terrain: "LAND", ownerId: "rival", ownershipState: "FRONTIER" }
        ] as never,
        activeLocks: []
      }
    });
    const seen = collectEvents(runtime);
    runtime.submitCommand({ commandId: "lance-1", sessionId: "s", playerId: "me", clientSeq: 1, issuedAt: 1_000, type: "AETHER_LANCE", payloadJson: JSON.stringify({ x: 5, y: 0 }) });
    await vi.waitFor(() => expect(fallen(seen)).toEqual([{ to: "me", payload: { type: "HOUSE_FALLEN", fallenPlayerId: "rival", x: 5, y: 0 } }]));
  });

  it("names nobody when a House's land simply decays or it leaves by itself", () => {
    const { runtime, seen } = fixture();
    const internals = runtime as unknown as { applyEncirclement(keys: string[], playerId: string, commandId: string): void };
    internals.applyEncirclement(["30,30"], "rival", "stranded-1");
    expect(fallen(seen)).toEqual([]);
  });
});

describe("announceHouseFallen", () => {
  it("treats repeated checks of one capture as one fall, and a later fall as a new one", () => {
    let now = 0;
    const emitEvent = vi.fn();
    const context = { players: new Map([["me", buildPlayer("me")], ["rival", buildPlayer("rival")]]), now: () => now, emitEvent };
    const by = takenByTile("me", "3,4");
    announceHouseFallen(context, "rival", "a", by);
    now += 1_000;
    announceHouseFallen(context, "rival", "a", takenByTile("me", "5,4"));
    expect(emitEvent).toHaveBeenCalledTimes(1);
    now += HOUSE_FALLEN_REPEAT_MS;
    announceHouseFallen(context, "rival", "b", by);
    expect(emitEvent).toHaveBeenCalledTimes(2);
  });

  it("ignores barbarians, the House itself and an unknown captor", () => {
    const emitEvent = vi.fn();
    const context = { players: new Map([["me", buildPlayer("me")]]), now: () => 0, emitEvent };
    announceHouseFallen(context, "barbarian-1", "a", takenByTile("me", "3,4"));
    announceHouseFallen(context, "me", "a", takenByTile("me", "3,4"));
    announceHouseFallen(context, "rival", "a", takenByTile("gone", "3,4"));
    announceHouseFallen(context, "rival", "a", takenByTile("me", undefined));
    expect(emitEvent).not.toHaveBeenCalled();
  });
});
