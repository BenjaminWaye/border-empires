// @vitest-environment happy-dom
// Owner 2026-12-23: "make manual attacks use regiments too". With regiments on, the Attack sheet for another House's
// garrisoned tile offers 2:1 / 3:1 / 4:1 (the server sends whole regiments, regiment-manual-attack.ts), drops the
// "Flag holds up to N MP from your pool" line (a flag never draws from the pool then), and a refused attack shows
// the server's "Needs N regiments" sentence. A frontier tile keeps its manpower sheet ("keep it at 15").
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { hideEffortConfirmSheet } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { attackFlagHoldsNote } from "../client-muster-fill-eta/client-muster-fill-eta.js";
import { launchAttacksWithEffort, type AttackLaunchDeps } from "../client-launch-attack-effort/client-launch-attack-effort.js";
import { explainActionFailureFromServer } from "../client-player-actions.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";
import { regimentAttackRatio } from "./client-regiments-attack-sheet.js";
import type { Tile } from "../client-types.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const regimentsOn = (): void => {
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [] }, 1_000);
};

const setup = (ownershipState: Tile["ownershipState"]) => {
  const state = createInitialState();
  state.me = "me";
  state.manpowerCap = 4_000;
  state.manpower = 4_000;
  state.tiles.set("0,0", { x: 0, y: 0, terrain: "LAND", ownerId: "me" } as Tile);
  state.tiles.set("0,1", { x: 0, y: 1, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 0, mode: "HOLD", updatedAt: Date.now() } } as Tile);
  state.tiles.set("1,0", { x: 1, y: 0, terrain: "LAND", ownerId: "enemy", ownershipState } as Tile);
  const deps: AttackLaunchDeps = {
    keyFor,
    pickOriginForTarget: () => state.tiles.get("0,0"),
    isTileOwnedByAlly: () => false,
    queueSpecificTargets: vi.fn((keys: string[]) => ({ queued: keys.length, skipped: 0, queuedKeys: keys })),
    processActionQueue: vi.fn(() => true),
    attackQueueFailureReason: () => "nope",
    pushFeed: vi.fn(),
    showCaptureAlert: vi.fn(),
    hideTileActionMenu: vi.fn()
  };
  return { state, deps };
};

const openSheet = (ownershipState: Tile["ownershipState"]) => {
  const { state, deps } = setup(ownershipState);
  launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: state.tiles.get("1,0")! }, deps);
  const presets = Array.from(document.querySelectorAll(".effort-confirm-preset small"), (el) => el.textContent);
  const notes = (document.querySelector("[data-effort-fill]")?.textContent ?? "").split("\n");
  return { state, presets, notes, slider: document.querySelector("[data-effort-value]") };
};

describe("the Attack sheet with regiments on", () => {
  afterEach(() => {
    hideEffortConfirmSheet();
    resetClientRegiments();
  });

  it("offers ratios, not manpower, at garrisoned enemy land, and says what it sends", () => {
    regimentsOn();
    const { presets, notes, slider } = openSheet("SETTLED");
    // Owner 2026-12-25: "why is there not 1:1?"
    expect(presets).toEqual(["1:1", "2:1", "3:1", "4:1"]);
    expect(slider).toBeNull();
    // No town to train in: the sheet says so instead of sending nobody (six-player playtest 2026-12-29).
    expect(notes).toEqual([""]);
    expect(document.querySelector("[data-effort-gate]")?.textContent).toBe("Needs 2 regiments. You can raise 0.");
    expect(document.querySelector<HTMLButtonElement>("[data-effort-go]")?.disabled).toBe(true);
  });

  it("leaves a frontier tile's sheet alone: no ratios, it keeps its own cost", () => {
    regimentsOn();
    const { presets, notes } = openSheet("FRONTIER");
    expect(presets.some((text) => /:1$/.test(text ?? ""))).toBe(false);
    expect(notes.some((line) => /regiment/.test(line))).toBe(false);
  });

  it("is unchanged with regiments off", () => {
    const { presets, notes } = openSheet("SETTLED");
    expect(presets.every((text) => /MP$/.test(text ?? ""))).toBe(true);
    // No Light without regiments: it would commit less than the tile's own cost.
    expect(presets).toHaveLength(3);
    expect(notes.join()).not.toMatch(/from your pool/);
    expect(document.querySelector("[data-effort-details-lines]")?.textContent).toMatch(/from your pool/);
  });

  it("drops the pool line, since a flag never draws from the pool", () => {
    regimentsOn();
    const { state } = setup("FRONTIER");
    expect(attackFlagHoldsNote(state, state.tiles.get("0,0"), state.tiles.get("1,0")!, 15)).toBe("");
  });

  it("reads the ratio back as the server does: Light 1, Normal 2, Extra 3, Double 4", () => {
    expect([30, 60, 90, 120].map((commit) => regimentAttackRatio(commit, 60))).toEqual([1, 2, 3, 4]);
    // A fort costs more, so the ratio is read against its own floor: Normal on a 120 fort is still 2.
    expect([60, 120, 180, 240].map((commit) => regimentAttackRatio(commit, 120))).toEqual([1, 2, 3, 4]);
  });

  it("shows the server's sentence when an attack is refused for want of regiments", () => {
    const message = "Needs 6–8 regiments for (71, 70), defended. 1 here — call more, or attack again at a lower effort.";
    expect(explainActionFailureFromServer("INSUFFICIENT_REGIMENTS", message)).toBe(message);
  });
});
