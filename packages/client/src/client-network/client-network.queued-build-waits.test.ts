import { describe, expect, it, vi } from "vitest";
import { FakeWebSocket, bindWithDeps, createState } from "./client-network.error-regression.test-helpers.js";

describe("a queued build still waiting for its slot", () => {
  // Regression (fast playtest run 13, pt-techtree): the second of two queued builds was refused a queue place for a moment.
  it("raises no alert for a queued build that still waits for its slot", () => {
    const state = createState();
    state.queuedDevelopmentDispatchPending = true;
    const showCaptureAlert = vi.fn();
    const ws = new FakeWebSocket();
    const { clearOptimisticTileState } = bindWithDeps(state, ws, { showCaptureAlert });
    ws.emit("message", { data: JSON.stringify({ type: "ERROR", code: "DEV_QUEUE_NO_SLOT_YET", message: "no free FOOD slot for manufactory" }) });
    expect(showCaptureAlert).not.toHaveBeenCalled();
    expect(clearOptimisticTileState).not.toHaveBeenCalled();
    expect(state.queuedDevelopmentDispatchPending).toBe(true);
  });
});
