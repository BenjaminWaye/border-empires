import { describe, expect, it } from "vitest";
import type { DomainTileState, FrontierCommandType } from "@border-empires/game-domain";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { WaypointWireStep } from "@border-empires/shared";
import { tryDrainWaypointQueue, type RuntimeWaypointDrainContext } from "./runtime-waypoint-drain.js";
import type { ServerWaypointQueueEntry } from "../player-runtime-summary.js";

const PLAYER_ID = "player-1";

function tile(x: number, y: number, overrides: Partial<DomainTileState> = {}): DomainTileState {
  return { x, y, terrain: "LAND", ...overrides };
}

type MakeContextOptions = {
  tiles?: Map<string, DomainTileState>;
  dispatchResultFor?: (x: number, y: number, actionType: FrontierCommandType) => boolean;
  rejectionCode?: string;
  isPlayerOnline?: boolean;
  hasActiveLockForPlayer?: boolean;
};

function makeContext(waypointQueue: ServerWaypointQueueEntry[], options: MakeContextOptions = {}) {
  const summary = { waypointQueue };
  const tiles = options.tiles ?? new Map<string, DomainTileState>();
  const dispatched: { command: CommandEnvelope; actionType: FrontierCommandType }[] = [];

  const context: RuntimeWaypointDrainContext = {
    summaryForPlayer: () => summary,
    now: () => 1000,
    tileAt: (x, y) => tiles.get(`${x},${y}`),
    isHostileOwner: (playerId, targetOwnerId) => Boolean(targetOwnerId) && targetOwnerId !== playerId,
    nextDrainCommandId: (playerId, x, y) => `drain:${playerId}:${x},${y}`,
    isPlayerOnline: () => options.isPlayerOnline ?? false,
    hasActiveLockForPlayer: () => options.hasActiveLockForPlayer ?? false,
    dispatchFrontierCommand: (command, actionType) => {
      dispatched.push({ command, actionType });
      if (!options.dispatchResultFor) return { accepted: true };
      const payload = JSON.parse(command.payloadJson) as { toX: number; toY: number };
      const accepted = options.dispatchResultFor(payload.toX, payload.toY, actionType);
      return accepted ? { accepted: true } : { accepted: false, code: options.rejectionCode ?? "BARRIER" };
    }
  };
  return { context, summary, dispatched, tiles };
}

const step = (ox: number, oy: number, tx: number, ty: number, action: "EXPAND" | "ATTACK" = "EXPAND"): WaypointWireStep => ({
  origin: { x: ox, y: oy },
  target: { x: tx, y: ty },
  action
});

describe("tryDrainWaypointQueue -- plan-carrying entries (steps[]/cursor)", () => {
  it("walks a 3-step plan one leg per call, using each step's real origin, and drops the entry once complete", () => {
    // Test 2 (plan doc): a 3-step plan enqueued, player offline: ticks
    // dispatch leg 1, 2, 3 in order with the real origins, one per tick, and
    // the entry is dropped after the last.
    const tiles = new Map([
      ["1,1", tile(1, 1, { ownerId: PLAYER_ID })], // only the first origin starts owned
      ["2,1", tile(2, 1)],
      ["3,1", tile(3, 1)],
      ["4,1", tile(4, 1)]
    ]);
    const steps = [step(1, 1, 2, 1), step(2, 1, 3, 1), step(3, 1, 4, 1)];
    const entry: ServerWaypointQueueEntry = { target: { x: 4, y: 1 }, queuedAt: 0, steps, cursor: 0 };
    const { context, summary, dispatched } = makeContext([entry], { tiles });

    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched).toHaveLength(1);
    expect(JSON.parse(dispatched[0]!.command.payloadJson)).toMatchObject({ fromX: 1, fromY: 1, toX: 2, toY: 1 });
    expect(summary.waypointQueue[0]!.cursor).toBe(1);

    // Simulates the previous leg's capture resolving before the next tick --
    // each step's origin becomes owned only once its own EXPAND has landed,
    // never pre-owned (that's the bug this test guards against: a step must
    // never dispatch from an origin the player doesn't actually hold yet).
    tiles.set("2,1", tile(2, 1, { ownerId: PLAYER_ID }));
    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched).toHaveLength(2);
    expect(JSON.parse(dispatched[1]!.command.payloadJson)).toMatchObject({ fromX: 2, fromY: 1, toX: 3, toY: 1 });
    expect(summary.waypointQueue[0]!.cursor).toBe(2);

    tiles.set("3,1", tile(3, 1, { ownerId: PLAYER_ID }));
    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched).toHaveLength(3);
    expect(JSON.parse(dispatched[2]!.command.payloadJson)).toMatchObject({ fromX: 3, fromY: 1, toX: 4, toY: 1 });
    expect(summary.waypointQueue).toHaveLength(1); // the last leg may still be lost
    tiles.set("4,1", tile(4, 1, { ownerId: PLAYER_ID }));
    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched).toHaveLength(3);
    expect(summary.waypointQueue).toHaveLength(0); // dropped -- complete
  });

  it("does not drain at all while the player is online", () => {
    // Test 3.
    const steps = [step(1, 1, 2, 1)];
    const entry: ServerWaypointQueueEntry = { target: { x: 2, y: 1 }, queuedAt: 0, steps, cursor: 0 };
    const { context, summary, dispatched } = makeContext([entry], { isPlayerOnline: true });

    tryDrainWaypointQueue(context, PLAYER_ID);

    expect(dispatched).toHaveLength(0);
    expect(summary.waypointQueue).toHaveLength(1);
    expect(summary.waypointQueue[0]!.cursor).toBe(0);
  });

  it("marks a stale mid-route step stalled, leaves cursor and entry in place, and stops dispatching it", () => {
    // Test 6.
    const tiles = new Map([
      ["1,1", tile(1, 1, { ownerId: PLAYER_ID })], // owned, so the origin pre-check passes and the mocked dispatch itself is what fails
      ["2,1", tile(2, 1)],
      ["3,1", tile(3, 1)]
    ]);
    const steps = [step(1, 1, 2, 1), step(2, 1, 3, 1)];
    const entry: ServerWaypointQueueEntry = { target: { x: 3, y: 1 }, queuedAt: 0, steps, cursor: 0 };
    // The dispatch itself (not the origin-ownership pre-check) is rejected as
    // genuinely invalid (not one of RETRYABLE_WAYPOINT_DRAIN_CODES).
    const { context, summary, dispatched } = makeContext([entry], { tiles, dispatchResultFor: () => false, rejectionCode: "ORIGIN_NOT_OWNED" });

    tryDrainWaypointQueue(context, PLAYER_ID);

    expect(dispatched).toHaveLength(1);
    expect(summary.waypointQueue).toHaveLength(1);
    expect(summary.waypointQueue[0]!.cursor).toBe(0);
    expect(summary.waypointQueue[0]!.stalled).toBe(true);

    // Stalled entries stay stalled and the server stops touching them --
    // another drain call makes no further dispatch attempt at all. Only
    // enqueue-time replacement (a newer plannedAt) clears `stalled`.
    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched).toHaveLength(1);
    expect(summary.waypointQueue[0]!.cursor).toBe(0);
    expect(summary.waypointQueue[0]!.stalled).toBe(true);
  });

  it("defers a retryable rejection (INSUFFICIENT_MANPOWER) without advancing the cursor, and the next tick retries", () => {
    // Test 7.
    const tiles = new Map([
      ["1,1", tile(1, 1, { ownerId: PLAYER_ID })],
      ["2,1", tile(2, 1)]
    ]);
    const steps = [step(1, 1, 2, 1)];
    const entry: ServerWaypointQueueEntry = { target: { x: 2, y: 1 }, queuedAt: 0, steps, cursor: 0 };
    let allow = false;
    const { context, summary, dispatched } = makeContext([entry], {
      tiles,
      dispatchResultFor: () => allow,
      rejectionCode: "INSUFFICIENT_MANPOWER"
    });

    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched).toHaveLength(1);
    expect(summary.waypointQueue[0]!.cursor).toBe(0);
    expect(summary.waypointQueue[0]!.stalled ?? false).toBe(false);

    allow = true;
    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched).toHaveLength(2);
    tiles.set("2,1", tile(2, 1, { ownerId: PLAYER_ID }));
    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(summary.waypointQueue).toHaveLength(0); // single-step plan, now complete
  });

  it("leaves a trackBarbarian plan entirely untouched by the offline drain", () => {
    // Test 8.
    const tiles = new Map([
      ["1,1", tile(1, 1)],
      ["2,1", tile(2, 1)]
    ]);
    const steps = [step(1, 1, 2, 1)];
    const entry: ServerWaypointQueueEntry = { target: { x: 2, y: 1 }, queuedAt: 0, steps, cursor: 0, trackBarbarian: true };
    const { context, summary, dispatched } = makeContext([entry], { tiles });

    tryDrainWaypointQueue(context, PLAYER_ID);

    expect(dispatched).toHaveLength(0);
    expect(summary.waypointQueue).toEqual([entry]);
  });

  it("advances the cursor without dispatching when a mid-route step's target is already owned", () => {
    const tiles = new Map([
      ["2,1", tile(2, 1, { ownerId: PLAYER_ID })], // already claimed some other way
      ["3,1", tile(3, 1)]
    ]);
    const steps = [step(1, 1, 2, 1), step(2, 1, 3, 1)];
    const entry: ServerWaypointQueueEntry = { target: { x: 3, y: 1 }, queuedAt: 0, steps, cursor: 0 };
    const { context, summary, dispatched } = makeContext([entry], { tiles });

    tryDrainWaypointQueue(context, PLAYER_ID);

    // Free advance past step 0, then a real dispatch for step 1.
    expect(dispatched).toHaveLength(1);
    expect(JSON.parse(dispatched[0]!.command.payloadJson)).toMatchObject({ fromX: 2, fromY: 1, toX: 3, toY: 1 });
  });

  it("skips the whole drain call while the player already has an unresolved lock", () => {
    // Regression: the tick scheduler fires every WAYPOINT_TICK_MS regardless
    // of whether the previous leg's EXPAND/ATTACK lock has resolved yet
    // (FRONTIER_CLAIM_MS/COMBAT_LOCK_MS can both exceed the tick interval).
    // Staging logs showed step N accepted, then step N+1 dispatched ~2s
    // later from step N's still-unclaimed target and rejected NOT_OWNER --
    // a non-retryable code, so the entry permanently stalled. This is the
    // one-dispatch-in-flight-at-a-time pacing plan §4 called for.
    const tiles = new Map([
      ["1,1", tile(1, 1, { ownerId: PLAYER_ID })],
      ["2,1", tile(2, 1)]
    ]);
    const steps = [step(1, 1, 2, 1), step(2, 1, 3, 1)];
    const entry: ServerWaypointQueueEntry = { target: { x: 3, y: 1 }, queuedAt: 0, steps, cursor: 0 };
    const { context, summary, dispatched } = makeContext([entry], { tiles, hasActiveLockForPlayer: true });

    tryDrainWaypointQueue(context, PLAYER_ID);

    expect(dispatched).toHaveLength(0);
    expect(summary.waypointQueue[0]!.cursor).toBe(0);
    expect(summary.waypointQueue[0]!.stalled ?? false).toBe(false);
  });

  it("defers a step whose origin tile isn't owned by this player yet, without dispatching or stalling", () => {
    // Second half of the same regression: even if the lock gate above were
    // ever bypassed (e.g. a stale in-process check), a step must never
    // dispatch from an origin this player doesn't actually hold -- that's
    // what produced the non-retryable NOT_OWNER rejection on staging.
    const tiles = new Map([
      ["2,1", tile(2, 1)], // step's origin -- not yet owned by PLAYER_ID
      ["3,1", tile(3, 1)]
    ]);
    const steps = [step(2, 1, 3, 1)];
    const entry: ServerWaypointQueueEntry = { target: { x: 3, y: 1 }, queuedAt: 0, steps, cursor: 0 };
    const { context, summary, dispatched } = makeContext([entry], { tiles });

    tryDrainWaypointQueue(context, PLAYER_ID);

    expect(dispatched).toHaveLength(0);
    expect(summary.waypointQueue[0]!.cursor).toBe(0);
    expect(summary.waypointQueue[0]!.stalled ?? false).toBe(false);

    // Once the origin is actually owned, the next tick dispatches normally.
    tiles.set("2,1", tile(2, 1, { ownerId: PLAYER_ID }));
    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched).toHaveLength(1);
    expect(JSON.parse(dispatched[0]!.command.payloadJson)).toMatchObject({ fromX: 2, fromY: 1, toX: 3, toY: 1 });
  });
});

describe("tryDrainWaypointQueue -- legacy target-only entries", () => {
  it("still behaves as a single-leg direct dispatch with no steps[]", () => {
    // Test 10.
    const tiles = new Map([["5,5", tile(5, 5)]]);
    const entry: ServerWaypointQueueEntry = { target: { x: 5, y: 5 }, queuedAt: 0 };
    const { context, summary, dispatched } = makeContext([entry], { tiles });

    tryDrainWaypointQueue(context, PLAYER_ID);

    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]!.actionType).toBe("EXPAND");
    expect(summary.waypointQueue).toHaveLength(0);
  });
});

describe("tryDrainWaypointQueue -- Expand To & Attack effort (commitManpower)", () => {
  const plan = (targetTile: DomainTileState, commitManpower: number | undefined) => {
    const tiles = new Map([
      ["1,1", tile(1, 1, { ownerId: PLAYER_ID })],
      ["2,1", tile(2, 1)],
      ["3,1", targetTile]
    ]);
    const entry: ServerWaypointQueueEntry = {
      target: { x: 3, y: 1 },
      queuedAt: 0,
      steps: [step(1, 1, 2, 1), step(2, 1, 3, 1, "ATTACK")],
      cursor: 0,
      ...(commitManpower != null ? { commitManpower } : {})
    };
    return { tiles, entry };
  };

  it("sends the chosen commitment on the final ATTACK leg against a SETTLED enemy target, and not on earlier legs", () => {
    const { tiles, entry } = plan(tile(3, 1, { ownerId: "enemy", ownershipState: "SETTLED" }), 150);
    const { context, dispatched } = makeContext([entry], { tiles });

    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(JSON.parse(dispatched[0]!.command.payloadJson)).not.toHaveProperty("commitManpower");

    tiles.set("2,1", tile(2, 1, { ownerId: PLAYER_ID }));
    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched[1]!.actionType).toBe("ATTACK");
    expect(JSON.parse(dispatched[1]!.command.payloadJson)).toMatchObject({ toX: 3, toY: 1, commitManpower: 150 });
  });

  it("omits the commitment when the target is only FRONTIER (extra manpower would buy no odds there)", () => {
    const { tiles, entry } = plan(tile(3, 1, { ownerId: "enemy", ownershipState: "FRONTIER" }), 150);
    tiles.set("2,1", tile(2, 1, { ownerId: PLAYER_ID }));
    const { context, dispatched } = makeContext([{ ...entry, cursor: 1 }], { tiles });

    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(JSON.parse(dispatched[0]!.command.payloadJson)).not.toHaveProperty("commitManpower");
  });

  it("sends the commitment against a FRONTIER target still holding captured ground", () => {
    const { tiles, entry } = plan(tile(3, 1, { ownerId: "enemy", ownershipState: "FRONTIER", captureHoldUntil: 1000 + 30_000 }), 30);
    tiles.set("2,1", tile(2, 1, { ownerId: PLAYER_ID }));
    const { context, dispatched } = makeContext([{ ...entry, cursor: 1 }], { tiles });

    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(JSON.parse(dispatched[0]!.command.payloadJson)).toMatchObject({ commitManpower: 30 });
  });
});

// Review of PR 3383: the yes to an attack names a House; offline, nobody can be asked about another one.
describe("an approved attack replayed offline", () => {
  const attackOn = (holder: string) => {
    const tiles = new Map([["1,1", tile(1, 1, { ownerId: PLAYER_ID })], ["2,1", tile(2, 1, { ownerId: holder })]]);
    const steps = [{ origin: { x: 1, y: 1 }, target: { x: 2, y: 1 }, action: "ATTACK" as const, ownerId: "ai-3" }];
    const made = makeContext([{ target: { x: 2, y: 1 }, queuedAt: 0, steps, cursor: 0 }], { tiles });
    tryDrainWaypointQueue(made.context, PLAYER_ID);
    return made;
  };

  it("goes when the approved House still holds the land", () => {
    expect(attackOn("ai-3").dispatched).toHaveLength(1);
  });

  it("stalls for a new yes when another House took it", () => {
    const { dispatched, summary } = attackOn("ai-7");
    expect(dispatched).toHaveLength(0);
    expect(summary.waypointQueue[0]).toMatchObject({ stalled: true, cursor: 0 });
  });

  // Dropped, the client took it for one the server never got, and fought the lost attack again on the same yes.
  it("keeps the entry when its last attack is beaten back, without fighting it again", () => {
    const { context, dispatched, summary } = attackOn("ai-3");
    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched).toHaveLength(1);
    expect(summary.waypointQueue[0]).toMatchObject({ target: { x: 2, y: 1 }, cursor: 1 });
  });

  it("holds a waypoint with no approved steps, and lets the ones behind it go", () => {
    const tiles = new Map([["1,1", tile(1, 1, { ownerId: PLAYER_ID })], ["2,1", tile(2, 1, { ownerId: "barbarian-1" })], ["1,2", tile(1, 2)]]);
    const { context, dispatched, summary } = makeContext(
      [{ target: { x: 2, y: 1 }, queuedAt: 0, steps: [], cursor: 0 }, { target: { x: 1, y: 2 }, queuedAt: 0, steps: [step(1, 1, 1, 2)], cursor: 0 }],
      { tiles }
    );
    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched.map((entry) => entry.actionType)).toEqual(["EXPAND"]);
    expect(summary.waypointQueue).toHaveLength(2);
  });

  it("does not let a lost launch tile hold up the ones behind it", () => {
    const tiles = new Map([["1,1", tile(1, 1, { ownerId: PLAYER_ID })], ["2,1", tile(2, 1)], ["3,1", tile(3, 1)], ["1,2", tile(1, 2)]]);
    const { context, dispatched } = makeContext(
      [{ target: { x: 3, y: 1 }, queuedAt: 0, steps: [step(2, 1, 3, 1)], cursor: 0 }, { target: { x: 1, y: 2 }, queuedAt: 0, steps: [step(1, 1, 1, 2)], cursor: 0 }],
      { tiles }
    );
    tryDrainWaypointQueue(context, PLAYER_ID);
    expect(dispatched).toHaveLength(1);
  });
});
