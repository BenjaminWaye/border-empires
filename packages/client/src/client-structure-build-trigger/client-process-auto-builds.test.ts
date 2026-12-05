import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { AUTO_BUILD_ORPHAN_GRACE_MS, processAutoBuilds } from "./client-process-auto-builds.js";

const frontierState = (structureType: "MANUFACTORY" | "HYDROWORKS" = "MANUFACTORY") => {
  const state = createInitialState();
  state.me = "me";
  state.tiles.set("4,4", { x: 4, y: 4, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" });
  state.autoBuildTargets.set("4,4", structureType);
  return state;
};
const at = (ms: number) => ({ now: () => ms });

describe("processAutoBuilds orphaned garrison + build", () => {
  it("drops a frontier build whose garrison stays gone past the grace period (lost across a server restart), and says so", () => {
    const state = frontierState();
    const pushFeed = vi.fn();
    processAutoBuilds(state, vi.fn(), { ...at(0), pushFeed });
    processAutoBuilds(state, vi.fn(), { ...at(AUTO_BUILD_ORPHAN_GRACE_MS - 1), pushFeed });
    expect(state.autoBuildTargets.has("4,4")).toBe(true);
    processAutoBuilds(state, vi.fn(), { ...at(AUTO_BUILD_ORPHAN_GRACE_MS), pushFeed });
    expect(state.autoBuildTargets.has("4,4")).toBe(false);
    expect(state.autoBuildOrphanedSince.size).toBe(0);
    expect(pushFeed).toHaveBeenCalledTimes(1);
  });

  it("keeps a placement build through a short gap in garrison progress (PLAYER_UPDATE race), then places it once settled", () => {
    const state = frontierState("HYDROWORKS");
    const trigger = vi.fn();
    processAutoBuilds(state, trigger, at(0)); // progress briefly wiped by an update
    state.settleProgressByTile.set("4,4", { startAt: 0, resolvesAt: 1, target: { x: 4, y: 4 }, awaitingServerConfirm: false });
    processAutoBuilds(state, trigger, at(5_000)); // next update restores it: gap timer resets
    state.settleProgressByTile.delete("4,4");
    processAutoBuilds(state, trigger, at(AUTO_BUILD_ORPHAN_GRACE_MS + 1_000)); // a fresh gap starts here
    expect(state.autoBuildTargets.get("4,4")).toBe("HYDROWORKS");
    state.tiles.set("4,4", { x: 4, y: 4, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
    processAutoBuilds(state, trigger, at(AUTO_BUILD_ORPHAN_GRACE_MS + 2_000));
    expect(trigger).toHaveBeenCalledWith("HYDROWORKS", expect.objectContaining({ x: 4, y: 4 }));
    expect(state.autoBuildOrphanedSince.size).toBe(0);
  });

  it("never drops a build while its garrison is still coming", () => {
    const pendingSettle = frontierState();
    pendingSettle.settleProgressByTile.set("4,4", { startAt: 0, resolvesAt: 1, target: { x: 4, y: 4 }, awaitingServerConfirm: false });
    const queuedSettle = frontierState();
    queuedSettle.developmentQueue.push({ kind: "SETTLE", x: 4, y: 4, tileKey: "4,4", label: "Garrison" });
    const notYetSent = frontierState();
    notYetSent.autoSettleTargets.add("4,4");
    for (const state of [pendingSettle, queuedSettle, notYetSent]) {
      processAutoBuilds(state, vi.fn(), at(0));
      processAutoBuilds(state, vi.fn(), at(AUTO_BUILD_ORPHAN_GRACE_MS * 10));
      expect(state.autoBuildTargets.get("4,4")).toBe("MANUFACTORY");
    }
  });
});
