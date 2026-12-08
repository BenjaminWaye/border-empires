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

  it("records nothing for Stay, so the flag only stages, as before", () => {
    const { state, launch, queueSpecificTargets } = setup();
    launch();
    go();
    expect(queueSpecificTargets).toHaveBeenCalled();
    expect(state.launchFlagOrders.size).toBe(0);
  });

  it("sends the picked orders to the flag the attack raised, only once its attack has gone out", () => {
    const { state, launch } = setup();
    launch();
    pickOrder("Inflict losses");
    go();
    // The attack parks and raises its flag at the firing tile (parkOrReuseMusterFlagForAttack).
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", true);
    state.pendingMusterAttacks.push({ targetX: 17, targetY: 10, fromX: 16, fromY: 10, musterTileKey: "16,10", queuedAt: Date.now() });
    const sendGameMessage = vi.fn(() => true);
    const flush = (): void => flushLaunchFlagOrders(state, { sendGameMessage, pushFeed: vi.fn() });
    flush();
    expect(sendGameMessage).not.toHaveBeenCalled(); // no flag yet
    raiseFlag(state, "16,10");
    flush();
    expect(sendGameMessage).not.toHaveBeenCalled(); // the launched attack is still waiting on it
    state.pendingMusterAttacks.length = 0;
    flush();
    expect(sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SET_MUSTER", x: 16, y: 10, mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "enemy" }));
    expect(state.launchFlagOrders.size).toBe(0);
  });

  it("drops the orders when the attack reuses a flag already near", () => {
    const { state, launch } = setup();
    launch();
    pickOrder("Take towns");
    go();
    expect(state.launchFlagOrders.size).toBe(1);
    bindLaunchFlagOrders(state, { x: 17, y: 10 }, "16,10", false);
    expect(state.launchFlagOrders.size).toBe(0);
  });
});
