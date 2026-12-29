// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { hideEffortConfirmSheet, isEffortConfirmSheetOpen } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { launchAttacksWithEffort, type AttackLaunchDeps } from "./client-launch-attack-effort.js";
import type { Tile } from "../client-types.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

// Three settled enemy tiles in a row: the tapped one, (1,0), is part of a connected region of three.
const setup = (region: string[] = ["1,0", "2,0", "3,0"]) => {
  const state = createInitialState();
  state.me = "me";
  state.manpowerCap = 1_000;
  state.tiles.set("0,0", { x: 0, y: 0, terrain: "LAND", ownerId: "me" } as Tile);
  state.tiles.set("0,1", { x: 0, y: 1, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 0, mode: "HOLD", updatedAt: Date.now() } } as Tile);
  for (const x of [1, 2, 3]) state.tiles.set(keyFor(x, 0), { x, y: 0, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" } as Tile);
  const queueSpecificTargets = vi.fn((keys: string[]) => ({ queued: keys.length, skipped: 0, queuedKeys: keys }));
  const deps: AttackLaunchDeps = {
    keyFor,
    pickOriginForTarget: () => state.tiles.get("0,0"),
    isTileOwnedByAlly: () => false,
    queueSpecificTargets,
    processActionQueue: vi.fn(() => true),
    attackQueueFailureReason: () => "nope",
    pushFeed: vi.fn(),
    showCaptureAlert: vi.fn(),
    hideTileActionMenu: vi.fn(),
    regionKeysFor: () => region
  };
  return { state, deps, queueSpecificTargets };
};

const click = (selector: string): void => {
  const el = document.querySelector<HTMLButtonElement>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  el.click();
};
const title = (): string => document.querySelector(".effort-confirm-title")?.textContent ?? "";

describe("Launch Attack sheet: This tile / All N connected", () => {
  afterEach(() => hideEffortConfirmSheet());

  it("offers the tapped tile's connected region on its sheet, starting on This tile", () => {
    const { state, deps } = setup();
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    const choices = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-target-scope]"));
    expect(choices.map((c) => c.querySelector(".effort-seg-name")?.textContent)).toEqual(["This tile", "All 3 connected"]);
    expect(choices[0]!.classList.contains("is-active")).toBe(true);
  });

  it("reopens the sheet for the whole region, and attacks all of it on confirm", () => {
    const { state, deps, queueSpecificTargets } = setup();
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    click('[data-target-scope="1"]');
    expect(isEffortConfirmSheetOpen()).toBe(true);
    expect(title()).toBe("Attack region · 3 tiles");
    expect(document.querySelector('[data-target-scope="1"]')?.classList.contains("is-active")).toBe(true);
    expect(document.querySelectorAll(".effort-confirm-overlay")).toHaveLength(1);
    click("[data-effort-go]");
    expect(queueSpecificTargets).toHaveBeenCalledTimes(1);
    expect(queueSpecificTargets).toHaveBeenCalledWith(["1,0", "2,0", "3,0"]);
  });

  // Regression (fast playtest run 3, pt-predator): Double fell back to Normal when the switch reopened the sheet.
  it("keeps the picked effort when the choice changes", () => {
    const { state, deps } = setup();
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    click('[data-effort-preset="double"]');
    click('[data-target-scope="1"]');
    expect(document.querySelector('[data-effort-preset="double"]')?.classList.contains("is-active")).toBe(true);
    click('[data-target-scope="0"]');
    expect(document.querySelector('[data-effort-preset="double"]')?.classList.contains("is-active")).toBe(true);
    expect(document.querySelector("[data-effort-value]")?.textContent).toBe("120");
  });

  it("switches back to the tapped tile alone", () => {
    const { state, deps, queueSpecificTargets } = setup();
    launchAttacksWithEffort(state, { targetKeys: ["1,0", "2,0", "3,0"], scope: "region", selected: state.tiles.get("1,0") }, deps);
    click('[data-target-scope="0"]');
    expect(title()).toBe("Attack (1, 0)");
    click("[data-effort-go]");
    expect(queueSpecificTargets).toHaveBeenCalledWith(["1,0"]);
  });

  it("has no switch for a lone tile or a box selection", () => {
    const lone = setup(["1,0"]);
    launchAttacksWithEffort(lone.state, { targetKeys: ["1,0"], scope: "single", selected: lone.state.tiles.get("1,0") }, lone.deps);
    expect(document.querySelector("[data-target-scope]")).toBeNull();
    hideEffortConfirmSheet();
    const bulk = setup();
    launchAttacksWithEffort(bulk.state, { targetKeys: ["1,0", "2,0"], scope: "bulk", selected: bulk.state.tiles.get("1,0") }, bulk.deps);
    expect(document.querySelector("[data-target-scope]")).toBeNull();
  });
});
