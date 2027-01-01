// @vitest-environment happy-dom
import { takeAttackSheetTarget } from "./client-attack-sheet-target.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defendingFortVariant, requiredMusterForFort } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import { attackCommitForTarget } from "../client-attack-commit/client-attack-commit.js";
import { hideEffortConfirmSheet, isEffortConfirmSheetOpen } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { launchAttacksWithEffort, type AttackLaunchDeps } from "./client-launch-attack-effort.js";
import type { Tile } from "../client-types.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

// A flag of the player's sits next to the firing tile by default, so these
// tests cover the effort sheet alone; the new-flag placement step is
// covered in client-launch-attack-flag-placement.test.ts.
const setup = (targets: Array<Partial<Tile> & { x: number; y: number }>) => {
  const state = createInitialState();
  state.me = "me";
  state.manpowerCap = 1_000;
  state.tiles.set("0,0", { x: 0, y: 0, terrain: "LAND", ownerId: "me" } as Tile);
  state.tiles.set("0,1", { x: 0, y: 1, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 0, mode: "HOLD", updatedAt: Date.now() } } as Tile);
  for (const t of targets) state.tiles.set(keyFor(t.x, t.y), { terrain: "LAND", ownerId: "enemy", ...t } as Tile);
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
    hideTileActionMenu: vi.fn()
  };
  return { state, deps, queueSpecificTargets };
};

const click = (selector: string): void => {
  const el = document.querySelector<HTMLButtonElement>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  el.click();
};

const floorOf = (tile: Tile): number => requiredMusterForFort(defendingFortVariant(tile.fort));

describe("Launch Attack effort sheet", () => {
  afterEach(() => hideEffortConfirmSheet());

  it("queues a FRONTIER target immediately, with no sheet (extra effort buys nothing there)", () => {
    const { state, deps, queueSpecificTargets } = setup([{ x: 1, y: 0, ownershipState: "FRONTIER" }]);
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    expect(isEffortConfirmSheetOpen()).toBe(false);
    expect(queueSpecificTargets).toHaveBeenCalledWith(["1,0"]);
  });

  it("opens the sheet for a SETTLED target and only queues once the player confirms, carrying the chosen effort", () => {
    const { state, deps, queueSpecificTargets } = setup([{ x: 1, y: 0, ownershipState: "SETTLED" }]);
    const tile = state.tiles.get("1,0")!;
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: tile }, deps);
    expect(isEffortConfirmSheetOpen()).toBe(true);
    expect(queueSpecificTargets).not.toHaveBeenCalled();

    click('[data-effort-preset="double"]');
    click("[data-effort-go]");
    expect(isEffortConfirmSheetOpen()).toBe(false);
    expect(queueSpecificTargets).toHaveBeenCalledWith(["1,0"]);
    expect(attackCommitForTarget(state, 1, 0)).toBe(floorOf(tile) * 2);
  });

  // Six-player playtest 2027-01-05 (pt-oldphone): the first word about it came after Launch Attack and Confirm Attack.
  it("says on the card itself that the attack ends the player's protection", () => {
    const { state, deps } = setup([{ x: 1, y: 0, ownershipState: "SETTLED" }]);
    state.tiles.set("9,9", { x: 9, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", afc: { newcomerProtection: { ownerId: "me", until: Date.now() + 3_600_000 } } } as unknown as Tile);
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    expect(document.querySelector(".effort-confirm-subtitle")?.textContent).toContain("Ends your protection (");
  });

  // Round 7 (pt-grandparent): "End your protection?" came before the odds, so it had to be answered blind.
  it("asks to end the player's protection only once the odds have been seen", () => {
    const { state, deps, queueSpecificTargets } = setup([{ x: 1, y: 0, ownershipState: "SETTLED" }]);
    state.tiles.set("9,9", { x: 9, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", afc: { newcomerProtection: { ownerId: "me", until: Date.now() + 3_600_000 } } } as unknown as Tile);
    const asked: Array<{ title: string; onConfirm: () => void }> = [];
    deps.showSupplyTradeSheet = (options) => { asked.push(options); return true; };
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    expect(isEffortConfirmSheetOpen()).toBe(true);
    expect(asked).toEqual([]);
    click("[data-effort-go]");
    expect(asked.map((sheet) => sheet.title)).toEqual(["End your protection?"]);
    expect(queueSpecificTargets).not.toHaveBeenCalled();
    asked[0]!.onConfirm();
    expect(queueSpecificTargets).toHaveBeenCalledWith(["1,0"]);
  });

  // Playtest Run 7 (pt-predator, Days 13-14): the town's Launch Attack stopped at Double (45%) with no slider,
  // while the flag sheet had one. Both sheets now give the same effort control.
  it("gives a single target the effort slider past Double, as the march sheet has", () => {
    const { state, deps } = setup([{ x: 1, y: 0, ownershipState: "SETTLED" }]);
    state.manpowerCap = 5_000;
    const tile = state.tiles.get("1,0")!;
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: tile }, deps);
    const slider = document.querySelector<HTMLInputElement>("[data-effort-slider]");
    expect(slider).not.toBeNull();
    expect(Number(slider!.max)).toBeGreaterThan(floorOf(tile) * 2);
  });

  // Playtest Run 6 (pt-warlord, pt-predator): players attacked without knowing what it cost.
  it("warns of the launch tile at risk before Go, and keeps what it spends and may stall behind Details", () => {
    const { state, deps } = setup([{ x: 1, y: 0, ownershipState: "SETTLED" }]);
    state.tiles.set("0,2", { x: 0, y: 2, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { type: "MARKET" } } as Tile);
    const tile = state.tiles.get("1,0")!;
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: tile }, deps);
    const notes = (): string[] => (document.querySelector("[data-effort-fill]")?.textContent ?? "").split("\n");
    const details = (): string => document.querySelector("[data-effort-details-lines]")?.textContent ?? "";
    expect(notes()).toEqual(["⚠ If beaten back, you lose (0, 0) · a fort there prevents it"]);
    expect(document.querySelector<HTMLElement>("[data-effort-details-lines]")?.hidden).toBe(true);
    expect(details()).toContain(`Spends ${floorOf(tile)} MP win or lose`);
    expect(details()).toMatch(/May pause growth 1h in 1 of your towns$/);
    expect(Array.from(document.querySelectorAll(".effort-confirm-warning")).map((el) => el.textContent)).toEqual([notes()[0]]);
    click('[data-effort-preset="double"]');
    expect(details()).toContain(`Spends ${floorOf(tile) * 2} MP win or lose`);
  });

  // Owner 2027-01-01: 19% against ground its taker would leave 19 seconds later, and not a word about waiting.
  it("says when freshly captured ground falls without a fight", () => {
    const { state, deps } = setup([{ x: 1, y: 0, ownershipState: "FRONTIER", captureHoldUntil: Date.now() + 19_000 }]);
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    expect(document.querySelector("[data-effort-fill]")?.textContent).toContain("Their troops leave in 19s. Wait, and it falls without a fight");
  });

  // Owner 2027-01-01: the bare sheet came up with no battle screen; only the tile panel's own button named its tile.
  it("names the tile its sheet is for, however the attack was asked for", () => {
    const { state, deps } = setup([{ x: 1, y: 0, ownershipState: "SETTLED" }, { x: 1, y: 1, ownershipState: "SETTLED" }]);
    for (const scope of ["single", "region"] as const) {
      launchAttacksWithEffort(state, { targetKeys: scope === "single" ? ["1,0"] : ["1,0", "1,1"], scope, selected: state.tiles.get("1,0") }, deps);
      expect(takeAttackSheetTarget()).toBe("1,0");
      expect(takeAttackSheetTarget()).toBeUndefined();
    }
    launchAttacksWithEffort(state, { targetKeys: ["1,0", "1,1"], scope: "bulk", selected: undefined }, deps);
    expect(takeAttackSheetTarget()).toBeUndefined();
  });

  // Fast playtest runs 9 and 10: the sheet never named the marching flag it would drain, nor the launch land lost under it.
  it("warns in the open sheet about a marching flag and lost launch land, for one tile and for several", () => {
    for (const keys of [["1,0"], ["1,0", "1,1"]]) {
      const { state, deps } = setup([{ x: 1, y: 0, ownershipState: "SETTLED" }, { x: 1, y: 1, ownershipState: "SETTLED" }]);
      Object.assign(state.tiles.get("0,1")!.muster!, { mode: "MARCH", commitManpower: 594, amount: 480, targetX: 30, targetY: 10 });
      let origin = state.tiles.get("0,0");
      launchAttacksWithEffort(state, { targetKeys: keys, scope: keys.length > 1 ? "bulk" : "single", selected: state.tiles.get("1,0") }, { ...deps, pickOriginForTarget: () => origin });
      const notes = (): string => document.querySelector("[data-effort-fill]")?.textContent ?? "";
      expect(notes()).toContain("⚠ May draw on your flag marching to (30, 10)");
      expect(notes()).not.toContain("Out of reach");
      origin = undefined;
      click('[data-effort-preset="double"]');
      expect(notes()).toContain("⚠ Out of reach");
      expect(notes()).not.toContain("If beaten back");
      hideEffortConfirmSheet();
    }
  });

  it("records nothing extra when the player keeps Normal", () => {
    const { state, deps, queueSpecificTargets } = setup([{ x: 1, y: 0, ownershipState: "SETTLED" }]);
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    click("[data-effort-go]");
    expect(queueSpecificTargets).toHaveBeenCalledTimes(1);
    expect(attackCommitForTarget(state, 1, 0)).toBeUndefined();
  });

  it("does not queue anything when the sheet is cancelled", () => {
    const { state, deps, queueSpecificTargets } = setup([{ x: 1, y: 0, ownershipState: "SETTLED" }]);
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    click("[data-effort-cancel]");
    expect(queueSpecificTargets).not.toHaveBeenCalled();
  });

  it("shows one presets-only sheet for several targets and applies the multiplier to each settled target's own floor", () => {
    const { state, deps, queueSpecificTargets } = setup([
      { x: 1, y: 0, ownershipState: "SETTLED" },
      { x: 2, y: 0, ownershipState: "SETTLED", fort: { status: "active", variant: "FORT" } as NonNullable<Tile["fort"]> },
      { x: 3, y: 0, ownershipState: "FRONTIER" }
    ]);
    launchAttacksWithEffort(state, { targetKeys: ["1,0", "2,0", "3,0"], scope: "region", selected: state.tiles.get("1,0") }, deps);
    expect(document.querySelector("[data-effort-slider]")).toBeNull();
    click('[data-effort-preset="extra"]');
    click("[data-effort-go]");
    expect(queueSpecificTargets).toHaveBeenCalledWith(["1,0", "2,0", "3,0"]);
    expect(attackCommitForTarget(state, 1, 0)).toBe(Math.ceil(floorOf(state.tiles.get("1,0")!) * 1.5));
    expect(attackCommitForTarget(state, 2, 0)).toBe(Math.ceil(floorOf(state.tiles.get("2,0")!) * 1.5));
    expect(attackCommitForTarget(state, 3, 0)).toBeUndefined();
  });
});

// 2026-11-12 playtest (pt-predator): on a region attack the presets-only sheet
// showed no odds, so Normal/Extra/Double looked like they changed nothing.
describe("region attack effort sheet odds", () => {
  afterEach(() => hideEffortConfirmSheet());

  it("shows the region's lowest win chance and moves it with the preset", () => {
    const { state, deps } = setup([
      { x: 1, y: 0, ownershipState: "SETTLED" },
      { x: 2, y: 0, ownershipState: "SETTLED" }
    ]);
    (state as { attackPreview?: unknown }).attackPreview = { fromKey: "0,0", toKey: "1,0", valid: true, winChance: 0.22, receivedAt: Date.now() };
    launchAttacksWithEffort(state, { targetKeys: ["1,0", "2,0"], scope: "region", selected: state.tiles.get("1,0") }, deps);
    const info = (): string => document.querySelector("[data-effort-info]")?.textContent ?? "";
    expect(info()).toContain("owest win so far 22% at (1, 0)");
    // No explanatory paragraph: each preset shows its own cost instead.
    expect(document.querySelector(".effort-confirm-subtitle")).toBeNull();
    expect(document.querySelector('[data-effort-preset="extra"] small')?.textContent).toMatch(/^\d+ MP$/);
    click('[data-effort-preset="double"]');
    expect(info()).toContain("owest win so far 36% at (1, 0)");
  });
});

describe("Launch Attack on a supply-trade partner", () => {
  afterEach(() => hideEffortConfirmSheet());
  const trade = { id: "t1", proposerId: "me", targetId: "enemy", proposerGives: { FOOD: 1 }, targetGives: {}, startedAt: 1, fulfilled: true };

  // HUD v2 shows row details only as a tooltip, which touch never shows: the
  // confirm sheet is what actually warns a phone player before trades end.
  it("asks to confirm a FRONTIER attack before queuing it, and queues on confirm", () => {
    const { state, deps, queueSpecificTargets } = setup([{ x: 1, y: 0, ownershipState: "FRONTIER" }]);
    state.resourceTradeAgreements = [trade];
    const sheets: Array<{ subtitle: string; onConfirm: () => void }> = [];
    deps.showSupplyTradeSheet = (options) => { sheets.push(options); return true; };
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    expect(queueSpecificTargets).not.toHaveBeenCalled();
    expect(sheets[0]?.subtitle).toContain("Attacking ends your 1 supply trade with");
    sheets[0]!.onConfirm();
    expect(queueSpecificTargets).toHaveBeenCalledWith(["1,0"]);
  });

  it("asks once for a bulk attack mixing a trade partner's frontier tiles", () => {
    const { state, deps } = setup([{ x: 1, y: 0, ownershipState: "FRONTIER" }, { x: 2, y: 0, ownershipState: "FRONTIER", ownerId: "other" }]);
    state.resourceTradeAgreements = [trade];
    const shown = vi.fn(() => true);
    deps.showSupplyTradeSheet = shown;
    launchAttacksWithEffort(state, { targetKeys: ["1,0", "2,0"], scope: "bulk", selected: undefined }, deps);
    expect(shown).toHaveBeenCalledTimes(1);
  });

  it("skips the confirm when the target House has no trade with the player", () => {
    const { state, deps, queueSpecificTargets } = setup([{ x: 1, y: 0, ownershipState: "FRONTIER" }]);
    const shown = vi.fn(() => true);
    deps.showSupplyTradeSheet = shown;
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    expect(shown).not.toHaveBeenCalled();
    expect(queueSpecificTargets).toHaveBeenCalledWith(["1,0"]);
  });
});

// 2026-12-04 report: Launch Attack on an Insurgent camp fired at once, so the
// battle preview (which opens with this sheet) never showed for a fight the
// camp can win.
describe("Launch Attack on a lone Insurgent camp", () => {
  afterEach(() => hideEffortConfirmSheet());

  it("asks first, showing the win chance, and queues only on confirm", () => {
    const { state, deps, queueSpecificTargets } = setup([{ x: 1, y: 0, ownershipState: "SETTLED", ownerId: "barbarian-1" }]);
    (state as { attackPreview?: unknown }).attackPreview = { fromKey: "0,0", toKey: "1,0", valid: true, winChance: 0.4, receivedAt: Date.now() };
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    expect(isEffortConfirmSheetOpen()).toBe(true);
    expect(queueSpecificTargets).not.toHaveBeenCalled();
    // Plain confirm: extra effort buys nothing against Insurgents.
    expect(document.querySelector("[data-effort-preset]")).toBeNull();
    expect(document.querySelector("[data-effort-info]")?.textContent).toContain("Win 40%");
    click("[data-effort-go]");
    expect(queueSpecificTargets).toHaveBeenCalledWith(["1,0"]);
  });

  it("still asks while the camp's odds are loading", () => {
    const { state, deps, queueSpecificTargets } = setup([{ x: 1, y: 0, ownershipState: "SETTLED", ownerId: "barbarian-1" }]);
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    expect(isEffortConfirmSheetOpen()).toBe(true);
    expect(queueSpecificTargets).not.toHaveBeenCalled();
    expect(document.querySelector("[data-effort-info]")?.textContent).toContain("Calculating win chance");
  });

  it("queues a certain win on Insurgent frontier at once", () => {
    const { state, deps, queueSpecificTargets } = setup([{ x: 1, y: 0, ownershipState: "FRONTIER", ownerId: "barbarian-1" }]);
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0") }, deps);
    expect(isEffortConfirmSheetOpen()).toBe(false);
    expect(queueSpecificTargets).toHaveBeenCalledWith(["1,0"]);
  });
});
