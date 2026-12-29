// @vitest-environment happy-dom
// Regression (fast playtest run 7, pt-warlord): "Attack Connected Region (33)" queued only the tiles touching the
// player's land, then stopped at 16 left with no word that it was over.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { launchAttacksWithEffort, type AttackLaunchDeps } from "../client-launch-attack-effort/client-launch-attack-effort.js";
import { attackCommitForTarget } from "../client-attack-commit/client-attack-commit.js";
import { hideEffortConfirmSheet } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { cancelOngoingCapture } from "../client-selected-actions/client-selected-actions.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { dispatchMusterTileAction } from "../client-muster-tile-actions.js";
import { followRegionAttack, noteRegionAttackResult, regionAttackText, stopRegionAttacks } from "./client-region-attack.js";

/** Own land at x=0, then a strip of `depth` enemy tiles going away from it, so only (1,0) can be attacked at first. */
const strip = (depth: number, over: Partial<Tile> = {}) => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = 1_000;
  state.manpowerCap = 1_000;
  state.playerNames.set("foe", "House Rivetstone");
  state.tiles.set("0,0", { x: 0, y: 0, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 50, mode: "HOLD", updatedAt: 0 } } as Tile);
  for (let x = 1; x <= depth; x += 1) state.tiles.set(`${x},0`, { x, y: 0, terrain: "LAND", ownerId: "foe", ownershipState: "FRONTIER", ...over } as Tile);
  const origin = (x: number): Tile | undefined => [state.tiles.get(`${x - 1},0`), state.tiles.get(`${x + 1},0`)].find((tile) => tile?.ownerId === "me");
  const sent: string[] = [];
  const deps: AttackLaunchDeps = {
    keyFor: (x, y) => `${x},${y}`,
    pickOriginForTarget: (x) => origin(x),
    isTileOwnedByAlly: () => false,
    queueSpecificTargets: (keys) => {
      const queuedKeys = keys.filter((key) => origin(Number(key.split(",")[0])));
      for (const key of queuedKeys) {
        const [x = 0, y = 0] = key.split(",").map(Number);
        state.actionQueue.push({ x, y } as (typeof state.actionQueue)[number]);
        sent.push(key);
      }
      return { queued: queuedKeys.length, skipped: keys.length - queuedKeys.length, queuedKeys };
    },
    processActionQueue: () => true,
    attackQueueFailureReason: () => "",
    pushFeed: vi.fn(),
    showCaptureAlert: vi.fn(),
    hideTileActionMenu: vi.fn()
  };
  /** The queued attack lands. */
  const resolve = (won: boolean): void => {
    const entry = state.actionQueue.shift();
    const tile = entry && state.tiles.get(`${entry.x},${entry.y}`);
    if (tile && won) state.tiles.set(`${tile.x},${tile.y}`, { ...tile, ownerId: "me" });
    if (tile) noteRegionAttackResult(state, `${tile.x},${tile.y}`, won);
  };
  const launch = (): void => {
    launchAttacksWithEffort(state, { targetKeys: Array.from({ length: depth }, (_, i) => `${i + 1},0`), scope: "region", selected: state.tiles.get("1,0") }, deps);
    document.querySelector<HTMLButtonElement>("[data-effort-confirm]")?.click();
  };
  return { state, deps, sent, resolve, launch };
};

const fronts = (count: number, world: ReturnType<typeof strip>, won = true): void => {
  for (let i = 0; i < count; i += 1) {
    world.resolve(won);
    vi.advanceTimersByTime(1_000);
  }
};

describe("region attack", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    hideEffortConfirmSheet();
    vi.useRealTimers();
  });

  it("carries on inward as the front moves, and says the region is taken", () => {
    const world = strip(4);
    world.launch();
    expect(world.sent).toEqual(["1,0"]);
    fronts(4, world);
    expect(world.sent).toEqual(["1,0", "2,0", "3,0", "4,0"]);
    vi.advanceTimersByTime(6_000);
    expect(world.state.feed[0]).toMatchObject({ title: "Region taken", text: "All 4 tiles from House Rivetstone", severity: "success" });
    expect(world.state.captureAlert).toBeUndefined();
    stopRegionAttacks(world.state);
  });

  it("says it is over when an attack fails, and does not try that tile again", () => {
    const world = strip(3);
    world.launch();
    fronts(1, world);
    fronts(1, world, false);
    vi.advanceTimersByTime(20_000);
    expect(world.sent).toEqual(["1,0", "2,0"]);
    expect(world.state.captureAlert).toMatchObject({ title: "Region attack over", detail: "Took 1 of 3 tiles from House Rivetstone · 1 attack failed · 1 out of reach", tone: "warn" });
  });

  it("stops when the pool and flags can't pay for one more", () => {
    const world = strip(3);
    world.launch();
    world.state.manpower = 0;
    world.state.tiles.get("0,0")!.muster!.amount = 0;
    fronts(1, world);
    vi.advanceTimersByTime(6_000);
    expect(world.sent).toEqual(["1,0"]);
    expect(world.state.captureAlert?.detail).toBe("Took 1 of 3 tiles from House Rivetstone · out of manpower · 1 out of reach");
  });

  it("never attacks a House a truce was agreed with, or one that took the tile meanwhile", () => {
    const truced = strip(3);
    truced.launch();
    truced.state.activeTruces = [{ otherPlayerId: "foe", otherPlayerName: "Rivetstone", startedAt: 0, endsAt: Date.now() + 3_600_000, createdByPlayerId: "foe" }];
    fronts(2, truced);
    expect(truced.sent).toEqual(["1,0"]);
    const changed = strip(3);
    changed.launch();
    changed.state.tiles.set("2,0", { ...changed.state.tiles.get("2,0")!, ownerId: "other" });
    fronts(2, changed);
    expect(changed.sent).toEqual(["1,0"]);
  });

  it("sends nothing more, and announces nothing, after a cancel", () => {
    const world = strip(3);
    world.launch();
    cancelOngoingCapture(world.state, () => true);
    world.state.tiles.set("1,0", { ...world.state.tiles.get("1,0")!, ownerId: "me" });
    vi.advanceTimersByTime(20_000);
    expect(world.sent).toEqual(["1,0"]);
    expect(world.state.feed.some((entry) => typeof entry !== "string" && entry.title?.startsWith("Region"))).toBe(false);
  });

  /** The first attack is locked on the server, out of the queue, its result due at `resolvesAt`. */
  const lockFirst = (world: ReturnType<typeof strip>, resolvesAt: number): void => {
    world.state.actionQueue.length = 0;
    world.state.detachedAttacksByCommandId.set("a", { targetX: 1, targetY: 0, startAt: 0, resolvesAt });
    world.state.musterTransitByCommand.set("a", {} as never);
  };

  it("survives Esc closing a menu while its fights are locked on the server", () => {
    const world = strip(3);
    world.launch();
    lockFirst(world, Date.now() + 500);
    cancelOngoingCapture(world.state, () => true);
    world.state.detachedAttacksByCommandId.clear();
    world.state.musterTransitByCommand.clear();
    world.state.tiles.set("1,0", { ...world.state.tiles.get("1,0")!, ownerId: "me" });
    vi.advanceTimersByTime(1_000);
    expect(world.sent).toEqual(["1,0", "2,0"]);
    stopRegionAttacks(world.state);
  });

  it("waits for a late combat result instead of calling it over", () => {
    const world = strip(3);
    world.launch();
    lockFirst(world, Date.now());
    vi.advanceTimersByTime(20_000);
    expect(world.state.captureAlert).toBeUndefined();
    world.state.detachedAttacksByCommandId.clear();
    world.state.tiles.set("1,0", { ...world.state.tiles.get("1,0")!, ownerId: "me" });
    vi.advanceTimersByTime(1_000);
    expect(world.sent).toEqual(["1,0", "2,0"]);
    stopRegionAttacks(world.state);
  });

  it("is called off by disbanding the flag that pays for it", () => {
    const world = strip(3);
    world.launch();
    dispatchMusterTileAction("muster_clear", world.state.tiles.get("0,0")!, { state: world.state, sendGameMessage: () => true, pushFeed: () => undefined, renderHud: () => undefined });
    fronts(2, world);
    expect(world.sent).toEqual(["1,0"]);
  });

  it("does not count a flag too far away to pay", () => {
    const world = strip(3);
    world.launch();
    world.state.manpower = 0;
    world.state.tiles.get("0,0")!.muster!.amount = 0;
    world.state.tiles.set("0,60", { x: 0, y: 60, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 500, mode: "HOLD", updatedAt: 0 } } as Tile);
    fronts(2, world);
    expect(world.sent).toEqual(["1,0"]);
    stopRegionAttacks(world.state);
  });

  it("does not call an attack that never happened a failed one", () => {
    const world = strip(2);
    world.launch();
    world.state.actionQueue.length = 0; // dropped: no flag free
    vi.advanceTimersByTime(6_000);
    expect(world.state.captureAlert?.detail).toBe("Took 0 of 2 tiles from House Rivetstone · 1 out of reach");
  });

  it("stops at a supply trade agreed since the launch, and says so", () => {
    const world = strip(3);
    world.launch();
    world.state.resourceTradeAgreements = [{ proposerId: "foe", targetId: "me" }] as unknown as typeof world.state.resourceTradeAgreements;
    fronts(1, world);
    vi.advanceTimersByTime(6_000);
    expect(world.sent).toEqual(["1,0"]);
    expect(world.state.captureAlert?.detail).toBe("Took 1 of 3 tiles from House Rivetstone · supply trade agreed");
  });

  it("changes the effort only of the tiles a second launch names", () => {
    const world = strip(3, { ownershipState: "SETTLED" });
    followRegionAttack(world.state, { targetKeys: ["1,0", "2,0", "3,0"], queuedKeys: [], effort: 1 }, world.deps);
    followRegionAttack(world.state, { targetKeys: ["2,0", "3,0"], queuedKeys: [], effort: 2 }, world.deps);
    vi.advanceTimersByTime(1_000);
    expect(world.sent).toEqual(["1,0"]);
    expect(attackCommitForTarget(world.state, 1, 0)).toBeUndefined();
    fronts(1, world);
    expect(attackCommitForTarget(world.state, 2, 0)).toBeGreaterThan(0);
    stopRegionAttacks(world.state);
  });

  it("follows on with the effort the player chose", () => {
    const world = strip(3, { ownershipState: "SETTLED" });
    launchAttacksWithEffort(world.state, { targetKeys: ["1,0", "2,0", "3,0"], scope: "region", selected: world.state.tiles.get("1,0") }, world.deps);
    Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((button) => button.textContent?.includes("Double"))?.click();
    Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((button) => button.textContent?.trim() === "Attack")?.click();
    const chosen = attackCommitForTarget(world.state, 2, 0);
    expect(chosen).toBeGreaterThan(0);
    world.state.attackCommitByTargetKey.clear(); // the first choice expired during a long front
    fronts(1, world);
    expect(attackCommitForTarget(world.state, 2, 0)).toBe(chosen);
    stopRegionAttacks(world.state);
  });

  it("keeps its words short", () => {
    expect(regionAttackText({ taken: 17, total: 33, failed: 2, why: ["out of manpower"], from: "House Rivetstone" })).toEqual({
      title: "Region attack over", detail: "Took 17 of 33 tiles from House Rivetstone · 2 attacks failed · out of manpower", label: "Took 17 of 33"
    });
  });
});
