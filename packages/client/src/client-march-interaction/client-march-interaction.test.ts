// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResourceSupplyAgreementStatus } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { noteHouseDirections } from "../client-ai-envoy/client-ai-envoy-contact.js";
import { resetMarchTargetsForTest } from "../client-march-targets/client-march-targets.js";
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { applyRegimentsMessage } from "../client-regiments/client-regiments-state.js";
import { installMarchInteraction, marchHintText, marchTargetDrag, MARCH_HINT_ID, resetMarchInteractionForTest, syncMarchInteraction } from "./client-march-interaction.js";

const marchingFlag: Tile = {
  x: 10, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
  muster: { ownerId: "me", amount: 40, mode: "MARCH", targetX: 14, targetY: 10, updatedAt: 0 }
};

const makeState = () => ({
  tiles: new Map<string, Tile>([["10,10", marchingFlag]]),
  me: "me",
  hover: undefined as { x: number; y: number } | undefined,
  allies: [] as string[],
  musterMarchTargeting: { active: false, originX: 0, originY: 0 },
  marchOriginPicking: { active: false, targetX: 0, targetY: 0 },
  scoutDronePicking: { active: false, stops: [], bumpAt: 0, shakeAt: 0, launches: 0 },
  arrowGesture: undefined as { origin: { x: number; y: number }; target: { x: number; y: number } } | undefined,
  pendingArrowGestureConfirm: undefined,
  incomingAttacksByTile: new Map<string, { attackerName: string; resolvesAt: number }>(),
  meName: "Me",
  playerNames: new Map<string, string>([["rival", "House Rival"]]),
  leaderboard: { overall: [], selfOverall: undefined, selfByTiles: undefined, selfByIncome: undefined, selfByTechs: undefined, byTiles: [], byIncome: [], byTechs: [] },
  resourceTradeAgreements: [] as ResourceSupplyAgreementStatus[]
});

afterEach(() => {
  resetMarchInteractionForTest();
  resetMarchTargetsForTest();
  document.body.innerHTML = "";
});

// Regression: after pressing March To nothing on screen said to tap where the flag should go.
describe("March To targeting banner", () => {
  // Six-player playtest 2026-12-29: "Attack…" asked for a tile when there was no enemy, and named none when there was.
  it("says when no enemy is in sight, with distance under the pointer", () => {
    const state = makeState();
    state.musterMarchTargeting = { active: true, originX: 10, originY: 10 };
    expect(marchHintText(state, 0)).toContain("No enemy in sight within 30 tiles. Tap a tile to march the flag at (10, 10) there");
    state.hover = { x: 50, y: 10 };
    expect(marchHintText(state, 0)).toContain("(50, 10) is 40 tiles, too far");
  });

  // Six-player playtest 2026-12-30 (pt-oldphone): a rival's border was 10 tiles away, and nothing said where to look.
  it("repeats which way the Houses that called lie, never an ally's", () => {
    const state = makeState();
    state.musterMarchTargeting = { active: true, originX: 10, originY: 10 };
    state.playerNames = new Map([["ai-1", "House Umberly"], ["ai-2", "House Pellbrook"]]);
    state.allies = ["ai-2"];
    noteHouseDirections({ "ai-1": "west", "ai-2": "north", "ai-3": "south" });
    expect(marchHintText(state, 0)).toContain("within 30 tiles. House Umberly lies to the west. Tap a tile");
    expect(marchHintText(state, 0)).not.toContain("Pellbrook");
    noteHouseDirections({});
    expect(marchHintText(state, 0)).toContain("within 30 tiles. Tap a tile");
  });

  // Six-player playtest round 18 (pt-warlord, pt-predator): one camp beaten, then "No enemy in sight" and the army went home.
  it("with no enemy in sight, offers a stage of the way to the nearest rival", () => {
    const state = makeState();
    const told = (nearestRival?: Record<string, unknown>): void =>
      void applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [], ...(nearestRival ? { nearestRival } : {}) }, 0);
    told({ playerId: "rival", direction: "east", tiles: 43, from: { x: 12, y: 10 }, toward: { x: 24, y: 10 } });
    const pickTarget = vi.fn();
    installMarchInteraction({ state, sendGameMessage: vi.fn(), renderHud: vi.fn(), pickTarget });
    state.musterMarchTargeting = { active: true, originX: 10, originY: 10 };
    expect(marchHintText(state, 0)).toBe("No enemy in sight. March that way, or tap a tile");
    syncMarchInteraction(0);
    const button = document.querySelector<HTMLButtonElement>("[data-march-target]");
    expect(button?.textContent).toContain("Towards House Rival");
    expect(button?.textContent).toContain("14 of 45 tiles");
    button!.click();
    expect(pickTarget).toHaveBeenCalledWith(24, 10);
    // Beside a town nobody holds too (round 20).
    state.tiles.set("12,10", { x: 12, y: 10, terrain: "LAND", town: { name: "Steamerlock", populationTier: "TOWN" } } as never);
    resetMarchTargetsForTest();
    syncMarchInteraction(5_000);
    expect(Array.from(document.querySelectorAll("[data-march-target]"), (el) => el.querySelector("span")?.textContent)).toEqual(["Steamerlock · unclaimed", "Towards House Rival"]);
    state.tiles.delete("12,10");
    resetMarchTargetsForTest();
    // Out of march range from here: the words say where the rival lies, as before.
    told({ playerId: "rival", direction: "east", tiles: 60, toward: { x: 60, y: 10 } });
    expect(marchHintText(state, 0)).toContain("Nearest rival: House Rival, 60 tiles east");
    told();
  });

  it("lists the targets in range, and sends the flag at the one tapped", () => {
    const state = makeState();
    for (let x = 11; x < 14; x += 1) state.tiles.set(`${x},10`, { x, y: 10, terrain: "LAND" });
    state.tiles.set("14,10", { x: 14, y: 10, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED", town: { name: "Near", populationTier: "TOWN" } } as unknown as Tile);
    const pickTarget = vi.fn();
    installMarchInteraction({ state, sendGameMessage: vi.fn(), renderHud: vi.fn(), pickTarget });
    state.musterMarchTargeting = { active: true, originX: 10, originY: 10 };
    syncMarchInteraction(0);
    const button = document.querySelector<HTMLButtonElement>("[data-march-target]");
    expect(button?.textContent).toContain("Near · House Rival");
    button!.click();
    expect(pickTarget).toHaveBeenCalledWith(14, 10);
    // The pick closes the picker: the list goes with it.
    state.musterMarchTargeting.active = false;
    syncMarchInteraction(1);
    expect(document.querySelector("[data-march-target]")).toBeNull();
  });

  it("shows the banner and a pointer-following arrow while targeting, and clears both on Cancel", () => {
    const state = makeState();
    installMarchInteraction({ state, sendGameMessage: vi.fn(), renderHud: vi.fn() });
    state.musterMarchTargeting = { active: true, originX: 10, originY: 10 };
    state.hover = { x: 12, y: 11 };
    syncMarchInteraction(0);
    const banner = document.getElementById(MARCH_HINT_ID);
    expect(banner?.style.display).toBe("flex");
    expect(state.arrowGesture).toEqual({ origin: { x: 10, y: 10 }, target: { x: 12, y: 11 } });
    (banner?.querySelector("[data-march-hint-cancel]") as HTMLButtonElement).click();
    syncMarchInteraction(0);
    expect(state.musterMarchTargeting.active).toBe(false);
    expect(state.arrowGesture).toBeUndefined();
    expect(banner?.style.display).toBe("none");
  });

  // Regression (first-15 round 2, pt-predator): at left:50% the fixed banner shrank to half the screen, so on a
  // 375px phone the prompt wrapped one or two words a line. It sizes to its text, capped at the screen width.
  it("sizes the banner to its text instead of half the screen", () => {
    const state = makeState();
    installMarchInteraction({ state, sendGameMessage: vi.fn(), renderHud: vi.fn() });
    state.musterMarchTargeting = { active: true, originX: 10, originY: 10 };
    syncMarchInteraction(0);
    const banner = document.getElementById(MARCH_HINT_ID);
    expect(banner?.style.width).toBe("max-content");
    expect(banner?.style.maxWidth).toBe("calc(100vw - 32px)");
  });
});

describe("dragging a march's destination", () => {
  it("re-targets the march when its destination is dragged to another tile", () => {
    const state = makeState();
    const sendGameMessage = vi.fn(() => true);
    installMarchInteraction({ state, sendGameMessage, renderHud: vi.fn() });
    expect(marchTargetDrag.begin(14, 10, 0, 0)).toBe(true);
    marchTargetDrag.move(16, 12, 40, 40);
    expect(state.arrowGesture?.target).toEqual({ x: 16, y: 12 });
    expect(marchTargetDrag.end()).toBe("moved");
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "SET_MUSTER", x: 10, y: 10, mode: "MARCH", targetX: 16, targetY: 12 });
    expect(state.arrowGesture).toBeUndefined();
  });

  // Regression (review): drag-retargeting onto a trade partner skipped the supply-trade confirm.
  it("asks to end supply trades before re-targeting onto a trade partner's tile", () => {
    const state = makeState();
    state.tiles.set("16,12", { x: 16, y: 12, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED" });
    state.resourceTradeAgreements = [{ id: "t", proposerId: "me", targetId: "rival", proposerGives: { FOOD: 1 }, targetGives: {}, startedAt: 1, fulfilled: true }];
    const sendGameMessage = vi.fn(() => true);
    const sheets: Array<{ subtitle: string; onConfirm: () => void }> = [];
    installMarchInteraction({ state, sendGameMessage, renderHud: vi.fn(), showSupplyTradeSheet: (options) => { sheets.push(options); return true; } });
    marchTargetDrag.begin(14, 10, 0, 0);
    marchTargetDrag.move(16, 12, 40, 40);
    expect(marchTargetDrag.end()).toBe("moved");
    expect(sendGameMessage).not.toHaveBeenCalled();
    expect(sheets[0]?.subtitle).toBe("Attacking ends your 1 supply trade with House Rival.");
    sheets[0]!.onConfirm();
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "SET_MUSTER", x: 10, y: 10, mode: "MARCH", targetX: 16, targetY: 12 });
  });

  // Regression (review): panning while picking where to send the scout drone re-targeted a march.
  it("does not start while picking where to send the scout drone", () => {
    const state = makeState();
    state.scoutDronePicking.active = true;
    const sendGameMessage = vi.fn(() => true);
    installMarchInteraction({ state, sendGameMessage, renderHud: vi.fn() });
    expect(marchTargetDrag.begin(14, 10, 0, 0)).toBe(false);
    expect(state.arrowGesture).toBeUndefined();
  });

  it("does not start on tiles that aren't a march destination, and a press without moving is a plain tap", () => {
    const state = makeState();
    const sendGameMessage = vi.fn(() => true);
    installMarchInteraction({ state, sendGameMessage, renderHud: vi.fn() });
    expect(marchTargetDrag.begin(3, 3, 0, 0)).toBe(false);
    expect(marchTargetDrag.begin(14, 10, 0, 0)).toBe(true);
    expect(marchTargetDrag.end()).toBe("tap");
    expect(sendGameMessage).not.toHaveBeenCalled();
  });

  it("refuses a drop beyond the march range and keeps the old target", () => {
    const state = makeState();
    const sendGameMessage = vi.fn(() => true);
    installMarchInteraction({ state, sendGameMessage, renderHud: vi.fn() });
    marchTargetDrag.begin(14, 10, 0, 0);
    marchTargetDrag.move(60, 10, 400, 0);
    expect(marchTargetDrag.end(0)).toBe("moved");
    expect(sendGameMessage).not.toHaveBeenCalled();
    expect(marchHintText(state, 1)).toContain("Too far");
  });

  // Regression (review): a slightly shaky tap on a march target, zoomed out,
  // landed on the next tile and silently moved the march.
  it("ignores pointer jitter below the drag threshold", () => {
    const state = makeState();
    const sendGameMessage = vi.fn(() => true);
    installMarchInteraction({ state, sendGameMessage, renderHud: vi.fn() });
    marchTargetDrag.begin(14, 10, 100, 100);
    marchTargetDrag.move(15, 10, 104, 102);
    expect(marchTargetDrag.end()).toBe("tap");
    expect(sendGameMessage).not.toHaveBeenCalled();
  });

  // Regression (review): dragging re-targeted a besieged flag (Change Target is
  // locked then) and claimed success even when nothing was sent.
  it("refuses while the flag is under siege, and says so when the message can't be sent", () => {
    const state = makeState();
    state.incomingAttacksByTile.set("10,10", { attackerName: "Rival", resolvesAt: Date.now() + 60_000 });
    const sendGameMessage = vi.fn(() => false);
    installMarchInteraction({ state, sendGameMessage, renderHud: vi.fn() });
    marchTargetDrag.begin(14, 10, 0, 0);
    marchTargetDrag.move(16, 12, 40, 40);
    expect(marchTargetDrag.end()).toBe("moved");
    expect(sendGameMessage).not.toHaveBeenCalled();
    expect(marchHintText(state, Date.now())).toContain("Under siege by Rival");
    state.incomingAttacksByTile.clear();
    marchTargetDrag.begin(14, 10, 0, 0);
    marchTargetDrag.move(16, 12, 40, 40);
    marchTargetDrag.end();
    expect(sendGameMessage).toHaveBeenCalledTimes(1);
    expect(marchHintText(state, Date.now())).toContain("Not connected");
  });
});
