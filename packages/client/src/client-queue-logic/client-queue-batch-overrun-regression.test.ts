// Playtest 2026-12-25: queueing three Manufactories with one slot already busy sent all three. Each answer to a
// queued entry is a player update, which cleared the "dispatch pending" flag while the slot count was still old.
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { RealtimeSocket } from "../client-socket-types.js";
import type { Tile } from "../client-types.js";
import { processDevelopmentQueue, sendDevelopmentBuild } from "./client-development-dispatch.js";

const KEYS = ["1,1", "2,1", "3,1"];

const setup = () => {
  const state = createInitialState();
  state.me = "me";
  const sent: unknown[] = [];
  for (const key of KEYS) {
    const [x, y] = key.split(",").map(Number) as [number, number];
    state.tiles.set(key, { x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
    state.developmentQueue.push({ kind: "BUILD", x, y, tileKey: key, label: "Manufactory", optimisticKind: "MANUFACTORY", payload: { type: "BUILD_STRUCTURE", x, y, structureType: "MANUFACTORY" } });
  }
  // The old count: one of three slots busy, whatever has been sent since.
  const developmentSlotSummary = () => ({ busy: 1, limit: 3, available: 2 });
  const process = () => processDevelopmentQueue(state, {
    ws: { readyState: 1, OPEN: 1 } as unknown as RealtimeSocket,
    authSessionReady: true,
    developmentSlotSummary,
    requestSettlement: vi.fn(() => true),
    sendDevelopmentBuild: (payload, optimistic, opts) => sendDevelopmentBuild(state, payload, optimistic, opts, {
      keyFor: (x, y) => `${x},${y}`, queueDevelopmentAction: vi.fn(() => true), developmentSlotSummary, developmentSlotReason: () => "Busy",
      renderHud: vi.fn(), pushFeed: vi.fn(), showCaptureAlert: vi.fn(), sendGameMessage: (message) => { sent.push(message); return true; }
    }),
    applyOptimisticStructureBuild: (x, y) => {
      const now = Date.now();
      const tile = state.tiles.get(`${x},${y}`)!;
      state.tiles.set(`${x},${y}`, { ...tile, optimisticPending: "structure_build", economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "under_construction", startedAt: now, completesAt: now + 60_000 } as NonNullable<Tile["economicStructure"]> });
    },
    applyOptimisticStructureRemoval: vi.fn(), pushFeed: vi.fn(), renderHud: vi.fn()
  });
  return { state, sent, process };
};

describe("dispatching a batch of queued builds", () => {
  it("sends the next build only once the server has answered the last", () => {
    const { state, sent, process } = setup();
    expect(process()).toBe(true);
    // The answer to another entry being queued arrives: not an answer to the build.
    state.queuedDevelopmentDispatchPending = false;
    expect(process()).toBe(false);
    expect(sent).toHaveLength(1);
    // The server's tile for the build arrives.
    const { optimisticPending: _pending, ...confirmed } = state.tiles.get("1,1")!;
    state.tiles.set("1,1", confirmed);
    expect(process()).toBe(true);
    expect(sent).toHaveLength(2);
  });

  // Review of #3391: with nothing queued, quick builds one after another skipped the queue and all went out.
  it("queues a second build pressed before the server has answered the first", () => {
    const { state, sent } = setup();
    const entries = state.developmentQueue.splice(0);
    const queued: string[] = [];
    const slots = () => ({ busy: 2, limit: 3, available: 1 });
    for (const entry of entries) {
      if (entry.kind !== "BUILD") continue;
      sendDevelopmentBuild(state, entry.payload, () => {
        const now = Date.now();
        state.tiles.set(entry.tileKey, { ...state.tiles.get(entry.tileKey)!, optimisticPending: "structure_build", economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "under_construction", startedAt: now, completesAt: now + 60_000 } as NonNullable<Tile["economicStructure"]> });
      }, entry, {
        keyFor: (x, y) => `${x},${y}`, queueDevelopmentAction: (next) => { queued.push(next.tileKey); return true; }, developmentSlotSummary: slots, developmentSlotReason: () => "Busy",
        renderHud: vi.fn(), pushFeed: vi.fn(), showCaptureAlert: vi.fn(), sendGameMessage: (message) => { sent.push(message); return true; }
      });
    }
    expect(sent).toHaveLength(1);
    expect(queued).toEqual(["2,1", "3,1"]);
  });

  it("does not hold the queue for good when no answer comes", () => {
    vi.useFakeTimers();
    try {
      const { state, sent, process } = setup();
      process();
      state.queuedDevelopmentDispatchPending = false;
      vi.advanceTimersByTime(10_001);
      expect(process()).toBe(true);
      expect(sent).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
