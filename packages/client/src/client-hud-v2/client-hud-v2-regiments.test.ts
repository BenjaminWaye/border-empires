// @vitest-environment happy-dom
import { REGIMENTS_MESSAGE_TYPE, type RegimentState } from "@border-empires/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import type { Tile } from "../client-types.js";
import type { HudV2Deps } from "./client-hud-v2-context.js";
import { installMarchInteraction, type MarchInteractionDeps } from "../client-march-interaction/client-march-interaction.js";
import { resetTargetOddsForTest } from "../client-march-targets/client-target-odds.js";
import { rememberRegimentBattleOdds, resetRegimentBattleOdds } from "../client-regiments/client-regiments-battle-odds.js";
import { resetMarchTargetsForTest } from "../client-march-targets/client-march-targets.js";
import { PRESSED_MS, regimentsClick, renderRegimentsScreen, regimentsEntryHtml, regimentsLine, regimentsScreenParts } from "./client-hud-v2-regiments.js";

const NOW = 5_000_000;
const town = { x: 10, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { name: "Hobble", type: "MARKET", populationTier: "CITY" } } as unknown as Tile;
const afc = { x: 30, y: 30, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", afc: { ownerId: "me", status: "active" } } as unknown as Tile;
const flag = { x: 14, y: 10, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 60, mode: "HOLD", regiments: [{ id: "f", homeX: 10, homeY: 10, size: 60 }] } } as unknown as Tile;
const state = (tiles: Tile[], manpower = 500) => ({ me: "me", manpower, tiles: new Map(tiles.map((t) => [`${t.x},${t.y}`, t])) });
const push = (regiments: RegimentState[], enabled = true) => applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled, serverNow: NOW, regiments }, NOW);
const elementOf = (html: string, selector: string): Element => {
  const host = document.createElement("div");
  host.innerHTML = html;
  const found = host.querySelector(selector);
  if (!found) throw new Error(`no ${selector} in ${html}`);
  return found;
};

afterEach(() => {
  resetClientRegiments();
  resetMarchTargetsForTest();
  resetTargetOddsForTest();
  resetRegimentBattleOdds();
});

// Six-player playtest 2026-12-29 (pt-oldphone, pt-grandparent): "One place that always shows my regiments: how many,
// where, resting or marching, with a button to send them."
describe("the Regiments screen", () => {
  // Six-player playtest 2026-12-30 (pt-predator): training one pushed the homes down, and the next tap trained at the wrong home.
  it("lists what is on the move below the homes, so training never moves their buttons", () => {
    push([]);
    document.body.innerHTML = '<div id="v2s-body"></div><div id="v2s-head-right"></div>';
    renderRegimentsScreen({ state: state([town, afc]) } as unknown as HudV2Deps);
    expect(Array.from(document.querySelectorAll("#v2s-body .v2r > div")).map((el) => el.id)).toEqual(["v2r-flags", "v2r-next", "v2r-homes", "v2r-targets", "v2r-moving"]);
  });

  it("counts every regiment and says where each is", () => {
    push([
      { id: "a", homeX: 30, homeY: 30, size: 100, status: "STATIONED" },
      { id: "b", homeX: 30, homeY: 30, size: 40, status: "STATIONED" },
      { id: "c", homeX: 30, homeY: 30, size: 100, status: "MARCHING", targetX: 14, targetY: 10, arrivesAt: NOW + 20_000 },
      { id: "d", homeX: 30, homeY: 30, size: 100, status: "TRAINING", readyAt: NOW + 45_000 }
    ]);
    const parts = regimentsScreenParts(state([town, afc, flag]), NOW);
    expect(parts.head).toContain("<strong>5</strong> of 8");
    expect(parts.head).toContain("1 ready · 1 on a flag · 1 marching · 1 training · 1 refilling");
    expect(parts.flags).toContain("(14, 10)");
    expect(parts.moving).toContain("AFC → ⚑ (14, 10)");
    expect(parts.moving).toContain("20s");
    expect(parts.moving).toContain("Training at AFC");
    expect(parts.homes).toContain("Hobble");
    expect(parts.homes).toContain("1 of 2");
  });

  // Six-player playtest 2027-01-01: three of six had an army and no idea where it could fight, or never used it.
  it("lists what the army can reach from its home, or says there is nothing it knows of", () => {
    push([{ id: "a", homeX: 30, homeY: 30, size: 100, status: "STATIONED" }]);
    const enemy = { x: 30, y: 34, terrain: "LAND", ownerId: "foe", ownershipState: "SETTLED", town: { name: "Ironelford", type: "MARKET", populationTier: "TOWN" } } as Tile;
    const way = [31, 32, 33].map((y) => ({ x: 30, y, terrain: "LAND" }) as Tile);
    const names = { playerNames: new Map([["foe", "Lanternholt"]]) };
    resetMarchTargetsForTest();
    const near = regimentsScreenParts({ ...state([town, afc, ...way, enemy]), ...names }, NOW).targets;
    expect(near).toContain("Ironelford · Lanternholt");
    expect(near).toContain('data-v2-regiments-show="30,34"');
    expect(near).toContain("4 tiles from AFC");
    resetMarchTargetsForTest();
    expect(regimentsScreenParts({ ...state([town, afc]), ...names }, NOW).targets).toContain("No enemy you have seen within 30 tiles. Scout drones find them.");
    // Six-player playtest 2027-01-04 (pt-warlord): a rival 11 tiles off that nobody had scouted.
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments: [{ id: "a", unitId: "LEVY", homeX: 30, homeY: 30, size: 100, status: "STATIONED" }], nearestRival: { playerId: "foe", direction: "northeast", tiles: 11 } });
    resetMarchTargetsForTest();
    expect(regimentsScreenParts({ ...state([town, afc]), ...names }, NOW).targets).toContain("Nearest rival: Lanternholt, 11 tiles northeast of your border. Not in sight yet: scout that way.");
    // Six-player playtest 2027-01-07 (pt-predator): 53 tiles off, past the drones' range too.
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments: [{ id: "a", unitId: "LEVY", homeX: 30, homeY: 30, size: 100, status: "STATIONED" }], nearestRival: { playerId: "foe", direction: "northwest", tiles: 53 } });
    resetMarchTargetsForTest();
    expect(regimentsScreenParts({ ...state([town, afc]), ...names }, NOW).targets).toContain("53 tiles northwest of your border. Too far to march: take land that way first.");
    resetMarchTargetsForTest();
    expect(regimentsScreenParts({ ...state([town, afc]), ...names }, NOW).targets).not.toContain("No enemy you have seen");
    // Six-player playtest 2027-01-07 (pt-oldphone): "In range: House Umberly", then another House as the nearest rival.
    const two = { playerNames: new Map([["foe", "Lanternholt"], ["near", "Mateo"]]) };
    const rivalIs = (playerId: string) => applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments: [{ id: "a", unitId: "LEVY", homeX: 30, homeY: 30, size: 100, status: "STATIONED" }], nearestRival: { playerId, direction: "northwest", tiles: 12 } });
    rivalIs("near");
    resetMarchTargetsForTest();
    expect(regimentsScreenParts({ ...state([town, afc, ...way, enemy]), ...two }, NOW).targets).toContain("Also near: Mateo, 12 tiles northwest");
    rivalIs("foe");
    resetMarchTargetsForTest();
    expect(regimentsScreenParts({ ...state([town, afc, ...way, enemy]), ...two }, NOW).targets).toContain("Nearest rival: Lanternholt, 12 tiles northwest");
    push([]);
    expect(regimentsScreenParts({ ...state([town, afc, enemy]), ...names }, NOW).targets).toBe("");
    // The same player looked for that rival seven minutes before training a regiment.
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments: [], nearestRival: { playerId: "foe", direction: "northwest", tiles: 53 } });
    expect(regimentsScreenParts({ ...state([town, afc]), ...names }, NOW).targets).toContain("Nearest rival: Lanternholt, 53 tiles northwest of your border");
  });

  // Six-player playtest 2027-01-01: pt-predator wanted the targets with their odds, pt-warlord a button for the next one.
  it("gives each target its odds, and sends an idle flag at one with March", () => {
    push([]);
    const ownFlag = { x: 30, y: 30, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 400, mode: "HOLD", regiments: ["f", "g", "h", "i"].map((id) => ({ id, homeX: 10, homeY: 10, size: 100 })) } } as unknown as Tile;
    const enemy = { x: 30, y: 34, terrain: "LAND", ownerId: "foe", ownershipState: "SETTLED", town: { name: "Ironelford", type: "MARKET", populationTier: "TOWN" } } as Tile;
    const way = [31, 32, 33].map((y) => ({ x: 30, y, terrain: "LAND" }) as Tile);
    const world = { ...state([town, ownFlag, ...way, enemy]), playerNames: new Map([["foe", "Lanternholt"]]) };
    const sendGameMessage = vi.fn(() => true);
    document.body.innerHTML = '<div id="v2s-body"></div><div id="v2s-head-right"></div>';
    renderRegimentsScreen({ state: world, sendGameMessage } as unknown as HudV2Deps, NOW);
    renderRegimentsScreen({ state: world, sendGameMessage } as unknown as HudV2Deps, NOW + 1_000);
    expect(sendGameMessage).toHaveBeenCalledTimes(1);
    expect(sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "ATTACK_PREVIEW", toX: 30, toY: 34, march: true }));
    expect(regimentsScreenParts(world, NOW).targets).not.toContain("Win");
    rememberRegimentBattleOdds("30,34", { units: 2, odds: [{ ratio: 2, regiments: 4, winChance: 0.74 }] });
    const html = regimentsScreenParts(world, NOW).targets;
    expect(html).toContain("Win 74% with 4 · 4 tiles from your flag");
    // Same playtest, pt-predator: "76%" beside a flag of two, for an army of four; the march card then opened at 13%.
    rememberRegimentBattleOdds("30,34", { units: 2, odds: [{ ratio: 1, regiments: 2, winChance: 0.13 }, { ratio: 2, regiments: 4, winChance: 0.74 }], between: [{ regiments: 3, winChance: 0.47 }] });
    const three = { ...ownFlag, muster: { ...ownFlag.muster, amount: 300, regiments: ownFlag.muster?.regiments?.slice(0, 3) } } as Tile;
    expect(regimentsScreenParts({ ...world, ...state([town, three, ...way, enemy], 0) }, NOW).targets).toContain("Win 47% with 3 · 4 tiles");
    const marchState = { ...world, musterMarchTargeting: { active: false, originX: 0, originY: 0 } };
    const pickTarget = vi.fn();
    installMarchInteraction({ state: marchState, sendGameMessage, renderHud: vi.fn(), pickTarget } as unknown as MarchInteractionDeps);
    const close = vi.fn();
    expect(regimentsClick({ state: world } as unknown as HudV2Deps, elementOf(html, "[data-v2-regiments-march]"), close)).toBe(true);
    expect(close).toHaveBeenCalled();
    expect(marchState.musterMarchTargeting).toEqual({ active: true, originX: 30, originY: 30 });
    expect(pickTarget).toHaveBeenCalledWith(30, 34);
  });

  it("sends one or all from a home to a flag, and trains where there is room", () => {
    push([
      { id: "a", homeX: 30, homeY: 30, size: 90, status: "STATIONED" },
      { id: "b", homeX: 30, homeY: 30, size: 100, status: "STATIONED" }
    ]);
    const html = regimentsScreenParts(state([town, afc, flag]), NOW).homes;
    const sendGameMessage = vi.fn(() => true);
    const deps = { sendGameMessage } as unknown as HudV2Deps;
    const close = vi.fn();
    expect(regimentsClick(deps, elementOf(html, '[data-v2-regiments-send="b"]'), close)).toBe(true);
    expect(sendGameMessage.mock.calls.map((call) => (call as unknown[])[0])).toEqual([{ type: "SEND_REGIMENT", regimentId: "b", x: 14, y: 10 }]);
    regimentsClick(deps, elementOf(html, '[data-v2-regiments-send="b,a"]'), close);
    expect(sendGameMessage).toHaveBeenCalledTimes(3);
    regimentsClick(deps, elementOf(html, '[data-v2-regiments-train="10,10"]'), close);
    expect((sendGameMessage.mock.lastCall as unknown[])[0]).toEqual({ type: "TRAIN_REGIMENT", x: 10, y: 10 });
    expect(close).not.toHaveBeenCalled();
  });

  // Six-player playtest 2027-01-06 (pt-warlord): back to "Train · 100 MP" after 4 s on a slow answer, so it was tapped again.
  it("keeps a tapped Train pressed through a slow answer, and gives it back in the end", () => {
    vi.useFakeTimers();
    try {
      push([]);
      const sendGameMessage = vi.fn(() => true);
      const deps = { sendGameMessage } as unknown as HudV2Deps;
      const train = elementOf(regimentsScreenParts(state([town]), NOW).homes, "[data-v2-regiments-train]") as HTMLButtonElement;
      regimentsClick(deps, train, vi.fn());
      vi.advanceTimersByTime(8_000);
      expect(train.textContent).toBe("Training…");
      regimentsClick(deps, train, vi.fn());
      expect(sendGameMessage).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(PRESSED_MS);
      expect(train.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says what to do with no flag or no regiment, and holds Train without the manpower", () => {
    push([{ id: "a", homeX: 30, homeY: 30, size: 100, status: "STATIONED" }]);
    expect(regimentsScreenParts(state([afc]), NOW).homes).toContain("Raise flag");
    push([]);
    const html = regimentsScreenParts(state([afc], 40), NOW).homes;
    expect(html).toContain("Train your first");
    expect((elementOf(html, "[data-v2-regiments-train]") as HTMLButtonElement).disabled).toBe(true);
  });

  // Six-player playtest 2026-12-29: training swapped two rows under the next tap, and two regiments idled unnoticed.
  it("keeps the homes in place as they fill, and names a flag with nothing to do", () => {
    const places = (): string[] => [...regimentsScreenParts(state([town, afc, flag]), NOW).homes.matchAll(/data-v2-regiments-show="([^"]+)"/g)].map((m) => m[1]!);
    push([]);
    const before = places();
    push([{ id: "a", homeX: 10, homeY: 10, size: 100, status: "STATIONED" }]);
    expect(places()).toEqual(before);
    expect(regimentsLine(state([town, afc, flag]))).toBe("1 ready · 1 on a flag · idle at (14, 10)");
  });

  it("opens from a row that is absent while regiments are off", () => {
    expect(regimentsEntryHtml(state([afc]), "x")).toBe("");
    push([]);
    expect(regimentsEntryHtml(state([afc]), "x")).toContain("guard towns and take camps");
    push([{ id: "a", homeX: 30, homeY: 30, size: 100, status: "STATIONED" }]);
    const row = regimentsEntryHtml(state([afc]), "x");
    expect(row).toContain('data-hud-v2-open="regiments"');
    expect(row).toContain("1 of 6");
  });
});
