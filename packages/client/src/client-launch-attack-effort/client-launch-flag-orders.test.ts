// @vitest-environment happy-dom
// Owner feedback 2026-12-08: "when doing launch attack when there is no flag there should be an option
// to do orders". The launch sheet's "Then the flag" row gives the flag the attack raises its orders,
// sent only once the flag is up and the launched attack has gone out.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { hideEffortConfirmSheet } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { launchAttacksWithEffort, type AttackLaunchDeps } from "./client-launch-attack-effort.js";
import { bindLaunchFlagOrders, flushLaunchFlagOrders } from "./client-launch-flag-orders.js";
import type { Tile } from "../client-types.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

// Own land x 10..16, House "enemy" x 17..20 (rows 5..15). Firing tile (16, 10); no flag anywhere.
const setup = (enemyOwner = "enemy", enemyState: Tile["ownershipState"] = "FRONTIER") => {
  const state = createInitialState();
  state.me = "me";
  state.manpowerCap = 1_000;
  state.musterFlagLimit = 2;
  for (let y = 5; y <= 15; y += 1) {
    for (let x = 10; x <= 20; x += 1) {
      const enemy = x >= 17;
      state.tiles.set(keyFor(x, y), { x, y, terrain: "LAND", ownerId: enemy ? enemyOwner : "me", ownershipState: enemy ? enemyState : "SETTLED" } as Tile);
    }
  }
  const queueSpecificTargets = vi.fn((keys: string[]) => ({ queued: keys.length, skipped: 0, queuedKeys: keys }));
  const deps: AttackLaunchDeps = {
    keyFor,
    pickOriginForTarget: (x, y) => state.tiles.get(keyFor(x - 1, y)),
    isTileOwnedByAlly: () => false,
    queueSpecificTargets,
    processActionQueue: vi.fn(() => true),
    attackQueueFailureReason: () => "nope",
    pushFeed: vi.fn(),
    showCaptureAlert: vi.fn(),
    hideTileActionMenu: vi.fn()
  };
  const launch = (): void => launchAttacksWithEffort(state, { targetKeys: ["17,10"], scope: "single", selected: state.tiles.get("17,10") }, deps);
  return { state, launch, queueSpecificTargets };
};

const orderLabels = (): string[] => Array.from(document.querySelectorAll("[data-flag-order] span")).map((el) => el.textContent ?? "");
const pickOrder = (label: string): void => {
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-flag-order]")).find((b) => b.textContent?.includes(label));
  if (!button) throw new Error(`no order ${label}`);
  button.click();
};
const go = (): void => document.querySelector<HTMLButtonElement>("[data-effort-go]")!.click();

const raiseFlag = (state: ReturnType<typeof createInitialState>, key: string): void => {
  const tile = state.tiles.get(key)!;
  tile.muster = { ownerId: "me", amount: 60, mode: "HOLD", updatedAt: Date.now() } as NonNullable<Tile["muster"]>;
};

describe("Launch Attack: orders for the new flag", () => {
  afterEach(() => hideEffortConfirmSheet());

  it("offers the orders, Stay first, with Inflict losses on the attacked House", () => {
    setup().launch();
    expect(orderLabels()).toEqual(["Stay", "Hold border", "Clear nearby", "Take towns", "Inflict losses"]);
    expect(document.querySelector('[data-flag-order="0"]')?.getAttribute("aria-checked")).toBe("true");
  });

  it("offers no Inflict losses against an Insurgent camp", () => {
    setup("barbarian-1", "BARBARIAN").launch();
    expect(orderLabels()).not.toContain("Inflict losses");
  });

  it("sends nothing for Stay, so the flag only stages, as before, and doesn't prompt for orders", () => {
    const { state, launch, queueSpecificTargets } = setup();
    launch();
    go();
    expect(queueSpecificTargets).toHaveBeenCalled();
    const deps = { ...flushDeps(), promptOrders: vi.fn() };
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", RAISE, deps);
    raiseFlag(state, "16,10");
    flushLaunchFlagOrders(state, deps);
    expect(deps.sendGameMessage).not.toHaveBeenCalled();
    expect(deps.promptOrders).not.toHaveBeenCalled();
    expect(state.launchFlagOrders.size).toBe(0);
  });

  // Owner 2026-12-09: a plain launch (no sheet, so no "Then the flag" row) raised a flag with no way to give
  // it orders there and then.
  it("offers Give orders for a flag a launch raised without asking, once its attack has gone out", () => {
    const { state } = setup();
    state.launchFlagOrders.set("target:17,10", { order: "stay", prompt: true, setAt: Date.now() });
    const deps = { ...flushDeps(), promptOrders: vi.fn() };
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", RAISE, deps);
    state.pendingMusterAttacks.push({ targetX: 17, targetY: 10, fromX: 16, fromY: 10, musterTileKey: "16,10", queuedAt: Date.now() });
    raiseFlag(state, "16,10");
    flushLaunchFlagOrders(state, deps);
    expect(deps.promptOrders).not.toHaveBeenCalled();
    state.pendingMusterAttacks.length = 0;
    flushLaunchFlagOrders(state, deps);
    expect(deps.promptOrders).toHaveBeenCalledWith(16, 10);
    expect(deps.sendGameMessage).not.toHaveBeenCalled();
    expect(state.launchFlagOrders.size).toBe(0);
  });

  // Review of the panel rework: every manual attack that raised a flag (waypoint steps, tile-menu attacks)
  // prompted, not only a Launch Attack that fired without its sheet.
  it("doesn't prompt for a flag raised by an attack that wasn't a sheetless Launch Attack", () => {
    const { state } = setup();
    const deps = { ...flushDeps(), promptOrders: vi.fn() };
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", RAISE, deps);
    raiseFlag(state, "16,10");
    flushLaunchFlagOrders(state, deps);
    expect(deps.promptOrders).not.toHaveBeenCalled();
  });

  it("doesn't prompt for a flag given orders while its attack was parked", () => {
    const { state } = setup();
    state.launchFlagOrders.set("target:17,10", { order: "stay", prompt: true, setAt: Date.now() });
    const deps = { ...flushDeps(), promptOrders: vi.fn() };
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", RAISE, deps);
    raiseFlag(state, "16,10");
    state.tiles.get("16,10")!.muster!.mode = "ADVANCE";
    flushLaunchFlagOrders(state, deps);
    expect(deps.promptOrders).not.toHaveBeenCalled();
  });

  it("doesn't prompt for a flag the launch only reused", () => {
    const { state } = setup();
    state.launchFlagOrders.set("target:17,10", { order: "stay", prompt: true, setAt: Date.now() });
    const deps = { ...flushDeps(), promptOrders: vi.fn() };
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", { raisingNew: false, joinsRaise: false }, deps);
    raiseFlag(state, "16,10");
    flushLaunchFlagOrders(state, deps);
    expect(deps.promptOrders).not.toHaveBeenCalled();
  });

  const flushDeps = () => ({ sendGameMessage: vi.fn(() => true), pushFeed: vi.fn() });
  const RAISE = { raisingNew: true, joinsRaise: false };

  // Review of this change: the orders went out when the attack was merely promoted to the action queue,
  // ahead of the ATTACK itself, so the flag's own auto-attack could take the target first.
  it("sends the picked orders to the flag the attack raised, only once the attack has left this client", () => {
    const { state, launch } = setup();
    launch();
    pickOrder("Inflict losses");
    go();
    const deps = flushDeps();
    // The attack parks and raises its flag at the firing tile (parkOrReuseMusterFlagForAttack).
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", RAISE, deps);
    state.pendingMusterAttacks.push({ targetX: 17, targetY: 10, fromX: 16, fromY: 10, musterTileKey: "16,10", queuedAt: Date.now() });
    const flush = (): void => flushLaunchFlagOrders(state, deps);
    flush();
    expect(deps.sendGameMessage).not.toHaveBeenCalled(); // no flag yet
    raiseFlag(state, "16,10");
    flush();
    expect(deps.sendGameMessage).not.toHaveBeenCalled(); // the attack is still parked on it
    // Promoted to the action queue: not sent yet either.
    state.pendingMusterAttacks.length = 0;
    state.actionQueue.push({ x: 17, y: 10 });
    state.queuedTargetKeys.add("17,10");
    flush();
    expect(deps.sendGameMessage).not.toHaveBeenCalled();
    // Marching to its firing tile (a deferred ATTACK): still not sent.
    state.actionQueue.length = 0;
    state.queuedTargetKeys.clear();
    state.deferredAttackByCommand.set("c1", { fromX: 16, fromY: 10, toX: 17, toY: 10, commandId: "c1", clientSeq: 1 });
    flush();
    expect(deps.sendGameMessage).not.toHaveBeenCalled();
    state.deferredAttackByCommand.clear();
    flush();
    expect(deps.sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SET_MUSTER", x: 16, y: 10, mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "enemy" }));
    expect(state.launchFlagOrders.size).toBe(0);
  });

  it("waits for every target of a region launch parked on the same new flag", () => {
    const { state } = setup();
    state.launchFlagOrders.set("target:17,10", { order: "towns", setAt: Date.now() });
    state.launchFlagOrders.set("target:17,11", { order: "towns", setAt: Date.now() });
    const deps = flushDeps();
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", RAISE, deps);
    bindLaunchFlagOrders(state, { x: 17, y: 11 }, "16,10", { raisingNew: false, joinsRaise: true }, deps);
    raiseFlag(state, "16,10");
    state.queuedTargetKeys.add("17,11");
    flushLaunchFlagOrders(state, deps);
    expect(deps.sendGameMessage).not.toHaveBeenCalled();
    state.queuedTargetKeys.clear();
    flushLaunchFlagOrders(state, deps);
    expect(deps.sendGameMessage).toHaveBeenCalledTimes(1);
  });

  it("drops the orders when the attack reuses a flag already near, or parks nothing", () => {
    const { state, launch } = setup();
    launch();
    pickOrder("Take towns");
    go();
    expect(state.launchFlagOrders.size).toBe(1);
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", { raisingNew: false, joinsRaise: false }, flushDeps());
    expect(state.launchFlagOrders.size).toBe(0);
    state.launchFlagOrders.set("target:17,10", { order: "towns", setAt: Date.now() });
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, undefined, { raisingNew: false, joinsRaise: false }, flushDeps());
    expect(state.launchFlagOrders.size).toBe(0);
  });

  // Review of this change: a refused raise left the flag entry, which then gave orders to a plain flag staged there later.
  it("drops the orders when the flag never came up and no attack waits on it any more", () => {
    const { state } = setup();
    state.launchFlagOrders.set("target:17,10", { order: "towns", setAt: Date.now() });
    const deps = flushDeps();
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", RAISE, deps);
    flushLaunchFlagOrders(state, deps);
    expect(state.launchFlagOrders.size).toBe(0);
    raiseFlag(state, "16,10");
    flushLaunchFlagOrders(state, deps);
    expect(deps.sendGameMessage).not.toHaveBeenCalled();
  });

  it("holds the orders while the new flag is under siege", () => {
    const { state } = setup();
    state.launchFlagOrders.set("target:17,10", { order: "towns", setAt: Date.now() });
    const deps = flushDeps();
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", RAISE, deps);
    raiseFlag(state, "16,10");
    state.incomingAttacksByTile.set("16,10", { attackerId: "enemy", resolvesAt: Date.now() + 60_000 } as never);
    flushLaunchFlagOrders(state, deps);
    expect(deps.sendGameMessage).not.toHaveBeenCalled();
    state.incomingAttacksByTile.clear();
    flushLaunchFlagOrders(state, deps);
    expect(deps.sendGameMessage).toHaveBeenCalled();
  });
});
