// Playtest 2026-12-25: Build 3 placed two Manufactories and answered "Action failed: development slots are busy";
// the third was dropped. The server sends plain BUILD_INVALID with no tile, which the requeue never matched.
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { recoverBusyDevelopmentAttempt, refusedDevelopmentTileKey } from "./client-busy-development-recovery.js";

const BUSY = "development slots are busy";

const setup = (type: "BUILD_STRUCTURE" | "REMOVE_STRUCTURE" = "BUILD_STRUCTURE") => {
  const state = createInitialState();
  state.me = "me";
  state.activeDevelopmentProcessCount = 1;
  state.developmentProcessLimit = 3;
  // A garrison sent earlier: the refused build must not be mistaken for it.
  state.latestSettleTargetKey = "9,9";
  state.lastDevelopmentAttempt = {
    kind: "BUILD", x: 3, y: 4, tileKey: "3,4", label: "Build Manufactory at (3, 4)", optimisticKind: "MANUFACTORY",
    payload: type === "BUILD_STRUCTURE" ? { type, x: 3, y: 4, structureType: "MANUFACTORY" } : { type, x: 3, y: 4 }
  };
  state.tiles.set("3,4", {
    x: 3, y: 4, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
    optimisticPending: type === "BUILD_STRUCTURE" ? "structure_build" : "structure_remove"
  });
  const deps = {
    clearOptimisticTileState: vi.fn(), clearSettlementProgress: vi.fn(),
    queue: { pushFeed: vi.fn(), renderHud: vi.fn(), sendGameMessage: vi.fn(() => true) }
  };
  return { state, deps };
};

describe("build refused because every slot was busy", () => {
  it("puts the build back in the queue when the refusal names no tile", () => {
    const { state, deps } = setup();
    const attempt = state.lastDevelopmentAttempt;
    expect(recoverBusyDevelopmentAttempt(state, { code: "BUILD_INVALID", message: BUSY, tileKey: undefined }, deps)).toBe(true);
    expect(state.developmentQueue).toEqual([attempt]);
    expect(state.lastDevelopmentAttempt).toBeUndefined();
    expect(state.activeDevelopmentProcessCount).toBe(3);
    expect(deps.clearOptimisticTileState).toHaveBeenCalledWith("3,4", true);
    expect(deps.queue.sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "DEV_QUEUE_ENQUEUE", tileKey: "3,4" }));
  });

  it("requeues a refused removal, but never takes one for a refused build", () => {
    const removal = setup("REMOVE_STRUCTURE");
    expect(recoverBusyDevelopmentAttempt(removal.state, { code: "BUILD_INVALID", message: BUSY, tileKey: undefined }, removal.deps)).toBe(false);
    expect(recoverBusyDevelopmentAttempt(removal.state, { code: "STRUCTURE_REMOVE_INVALID", message: BUSY, tileKey: undefined }, removal.deps)).toBe(true);
    expect(removal.state.developmentQueue).toHaveLength(1);
  });

  it("leaves every other refusal to be reported", () => {
    const { state, deps } = setup();
    expect(recoverBusyDevelopmentAttempt(state, { code: "BUILD_INVALID", message: "tile already has structure", tileKey: undefined }, deps)).toBe(false);
    expect(state.developmentQueue).toEqual([]);
    expect(state.activeDevelopmentProcessCount).toBe(1);
  });

  // Review of #3391: any other refusal cleared the last garrison's tile instead, leaving a ghost that held the queue.
  it("names the refused build's own tile, and the last garrison only for a garrison", () => {
    const { state } = setup();
    expect(refusedDevelopmentTileKey(state, { code: "BUILD_INVALID", tileKey: undefined })).toBe("3,4");
    expect(refusedDevelopmentTileKey(state, { code: "SETTLE_INVALID", tileKey: undefined })).toBe("9,9");
    expect(refusedDevelopmentTileKey(state, { code: "BUILD_INVALID", tileKey: "7,7" })).toBe("7,7");
  });
});
