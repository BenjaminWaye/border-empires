// @vitest-environment happy-dom
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { notifyCombatResult } from "../client-network/client-combat-result-notifications.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { BATTLE_BANNER_MS, battleBannerText, dismissBattleBanner, noteBattleEnd, noteFightOdds, syncBattleBanner, type BannerBattle } from "./client-battle-banner.js";

const battle = (extra: Partial<BannerBattle> = {}): BannerBattle => ({ x: 5, y: 6, end: "won", place: "Insurgent camp", loss: 30, coin: 25, odds: 0.67, ...extra });

beforeEach(() => {
  document.body.innerHTML = '<div class="hud-v2-top"><div id="hud-v2-bar"></div></div>';
  dismissBattleBanner();
});
afterEach(() => resetClientRegiments());

const shown = (): string | undefined => {
  const slot = document.getElementById("battle-banner");
  return slot && !slot.hidden ? slot.textContent ?? "" : undefined;
};

describe("the battle banner", () => {
  it("says what was taken, the odds, the losses and the coin", () => {
    expect(battleBannerText([battle()])).toEqual({ title: "Victory", line: "Insurgent camp taken", detail: "Odds 67% · your regiments lost 30 · +25 coin", tone: "won" });
  });

  // Playtest 2026-12-29 (pt-warlord): "89% win chance, then Beaten back · -60 MP and nothing about why".
  it("says a likely win that was lost was bad luck", () => {
    expect(battleBannerText([battle({ end: "lost", odds: 0.89, coin: 0, loss: 60 })])).toEqual({
      title: "Beaten back", line: "Insurgent camp stood", detail: "Odds 89% · bad luck · your regiments lost 60", tone: "lost"
    });
  });

  it("puts battles that end together on one banner", () => {
    expect(battleBannerText([battle(), battle({ x: 9, place: "", coin: 0, loss: 10 })])).toMatchObject({ title: "2 battles won", line: "Insurgent camp", detail: "Your regiments lost 40 · +25 coin" });
  });

  it("shows once the player can see it, for its time, then goes", () => {
    noteBattleEnd(battle(), 1_000);
    syncBattleBanner(document, false, 2_000);
    expect(shown()).toBeUndefined();
    syncBattleBanner(document, true, 3_000);
    expect(shown()).toContain("Insurgent camp taken");
    expect(document.body.classList.contains("battle-banner-up")).toBe(true); // the guide's card waits: it covered the banner on a phone
    syncBattleBanner(document, true, 3_000 + BATTLE_BANNER_MS);
    expect(shown()).toBeUndefined();
    expect(document.body.classList.contains("battle-banner-up")).toBe(false);
  });

  // pt-oldphone, 2026-12-29: won a camp while on the map screen for over a minute and never saw it.
  it("waits minutes for the player to come back to the map", () => {
    noteBattleEnd(battle(), 1_000);
    syncBattleBanner(document, false, 2_000);
    syncBattleBanner(document, true, 5 * 60_000);
    expect(shown()).toContain("Insurgent camp taken");
  });

  const result = (tile: Partial<Tile>, attackerWon = true): void => {
    const state = createInitialState();
    state.me = "me";
    noteFightOdds({ x: 5, y: 6 }, 0.75);
    notifyCombatResult(state, { commandId: `c-${Math.random()}`, attackType: "ATTACK", attackerWon, target: { x: 5, y: 6 }, defenderOwnerId: "barbarian-1", manpowerDelta: -20, pillagedGold: 12 },
      { targetTileBefore: { x: 5, y: 6, terrain: "LAND", ownerId: "barbarian-1", ...tile } as Tile, originTileBefore: undefined }, "4,6",
      { keyFor: (x, y) => `${x},${y}`, combatResolutionAlert: () => ({ title: "t", detail: "d", tone: "success" }), wasPredictedCombatAlreadyShown: () => false, appendFeedEntry: () => undefined, showCaptureAlert: () => undefined });
    syncBattleBanner(document, true);
  };

  it("comes up for a camp won by a flag, and not for frontier or with regiments off", () => {
    result({ ownershipState: "SETTLED" });
    expect(shown()).toBeUndefined();
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    result({ ownershipState: "FRONTIER" });
    expect(shown()).toBeUndefined();
    result({ ownershipState: "SETTLED" });
    expect(shown()).toContain("Insurgent camp taken");
    expect(shown()).toContain("Odds 75%");
  });
});
