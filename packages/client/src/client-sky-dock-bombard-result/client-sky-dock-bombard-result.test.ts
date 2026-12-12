import { describe, expect, it, vi } from "vitest";
import { applySkyDockBombardResult } from "./client-sky-dock-bombard-result.js";

describe("applySkyDockBombardResult", () => {
  it("queues the impact and reports a partial hit", () => {
    const state = { bombardFxQueue: [] as Array<{ x: number; y: number; queuedAt: number; tiles: Array<{ dx: number; dy: number; outcome: "hit" | "miss" }> }> };
    const pushFeed = vi.fn();
    applySkyDockBombardResult({ x: 4, y: 5, targetableTiles: 2, hitTiles: 1, missedTiles: 1, tiles: [{ dx: 0, dy: 0, outcome: "hit" }, { dx: 1, dy: 0, outcome: "miss" }, { dx: "x" }] }, state, pushFeed);
    expect(state.bombardFxQueue[0]).toMatchObject({ x: 4, y: 5, tiles: [{ dx: 0, dy: 0, outcome: "hit" }, { dx: 1, dy: 0, outcome: "miss" }] });
    expect(pushFeed).toHaveBeenCalledWith(expect.stringContaining("1/2"), "combat", "warn");
  });

  it("warns when nothing was in range and queues no effect", () => {
    const state = { bombardFxQueue: [] as never[] };
    const pushFeed = vi.fn();
    applySkyDockBombardResult({ x: 1, y: 1, targetableTiles: 0, tiles: [] }, state, pushFeed);
    expect(state.bombardFxQueue).toHaveLength(0);
    expect(pushFeed).toHaveBeenCalledWith("Bombardment found no enemy tiles in range.", "combat", "warn");
  });
});
