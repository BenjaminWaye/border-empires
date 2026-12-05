import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { processAutoBuilds } from "./client-process-auto-builds.js";

const frontierState = () => {
  const state = createInitialState();
  state.me = "me";
  state.tiles.set("4,4", { x: 4, y: 4, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" });
  state.autoBuildTargets.set("4,4", "MANUFACTORY");
  return state;
};

describe("processAutoBuilds orphaned garrison + build", () => {
  it("drops a frontier build whose garrison was lost (e.g. across a server restart)", () => {
    const state = frontierState();
    processAutoBuilds(state, vi.fn());
    expect(state.autoBuildTargets.has("4,4")).toBe(false);
  });

  it("keeps the build while its garrison is still coming", () => {
    const pendingSettle = frontierState();
    pendingSettle.settleProgressByTile.set("4,4", { startAt: 0, resolvesAt: 1, target: { x: 4, y: 4 }, awaitingServerConfirm: false });
    const queuedSettle = frontierState();
    queuedSettle.developmentQueue.push({ kind: "SETTLE", x: 4, y: 4, tileKey: "4,4", label: "Garrison" });
    const notYetSent = frontierState();
    notYetSent.autoSettleTargets.add("4,4");
    for (const state of [pendingSettle, queuedSettle, notYetSent]) {
      processAutoBuilds(state, vi.fn());
      expect(state.autoBuildTargets.get("4,4")).toBe("MANUFACTORY");
    }
  });
});
