// @vitest-environment happy-dom
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { syncRegimentBanner } from "../client-regiments/client-regiments-promotions.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { notifyCombatResult } from "../client-network/client-combat-result-notifications.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { createInitialState } from "../client-state/client-state.js";
import { battleCourseFrom, fightLookAt } from "./client-battle-course.js";
import { trackOwnFightStart } from "./client-own-fight.js";
import type { Tile } from "../client-types.js";
import { fightOddsSentence, BATTLE_BANNER_MS, PLACE_TAKEN_BANNER_MS, battleBannerText, dismissBattleBanner, noteBattleEnd, noteFightOdds, noteFightStart, syncBattleBanner, type BannerBattle } from "./client-battle-banner.js";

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

  // Six-player playtest 2027-01-06 (pt-oldphone): the first assault failed, and a small map label was all there was to see.
  it("says an army beaten back goes again, and stays as long as a win does", () => {
    const beaten = battle({ end: "lost", coin: 0, loss: 60, again: true });
    expect(battleBannerText([beaten])).toMatchObject({ title: "Beaten back", line: "Insurgent camp stood · your army goes again" });
    noteBattleEnd(beaten, 1_000);
    syncBattleBanner(document, true, 1_000);
    syncBattleBanner(document, true, 1_000 + BATTLE_BANNER_MS);
    expect(shown()).toContain("Beaten back");
  });

  it("says so only when the army left on the flag is still marching and fit to", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    const line = (mode: "MARCH" | "HOLD", amount: number): string | undefined => {
      dismissBattleBanner();
      const state = createInitialState();
      state.me = "me";
      state.tiles.set("4,6", { x: 4, y: 6, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", muster: { ownerId: "me", amount, mode, updatedAt: 1 } } as Tile);
      const camp = { x: 5, y: 6, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" } as Tile;
      notifyCombatResult(state, { commandId: `c-${mode}-${amount}`, attackType: "ATTACK", attackerWon: false, defenderOwnerId: "barbarian-1", target: { x: 5, y: 6 }, origin: { x: 4, y: 6 }, manpowerDelta: -60 }, { targetTileBefore: camp, originTileBefore: undefined }, "4,6", {
        keyFor: (x, y) => `${x},${y}`, combatResolutionAlert: () => ({ title: "", detail: "", tone: "warn" }), wasPredictedCombatAlreadyShown: () => false, appendFeedEntry: () => undefined, showCaptureAlert: () => undefined
      });
      syncBattleBanner(document, true);
      return shown();
    };
    expect(line("MARCH", 300)).toContain("your army goes again");
    expect(line("MARCH", 90)).not.toContain("goes again");
    expect(line("HOLD", 300)).not.toContain("goes again");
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
    syncBattleBanner(document, true, 3_000 + PLACE_TAKEN_BANNER_MS);
    expect(shown()).toBeUndefined();
    expect(document.body.classList.contains("battle-banner-up")).toBe(false);
  });

  // Six-player playtest 2027-01-05 (pt-explorer): it lay over the title of the sheet opened next.
  it("steps aside for a tile's sheet and comes back after it", () => {
    noteBattleEnd(battle(), 1_000);
    syncBattleBanner(document, true, 1_000);
    const menu = document.createElement("div");
    menu.id = "hud-v2-tile";
    document.body.append(menu);
    syncBattleBanner(document, true, 2_000);
    expect(shown()).toBeUndefined();
    menu.hidden = true;
    syncBattleBanner(document, true, 3_000);
    expect(shown()).toContain("Insurgent camp taken");
  });

  // Round 21 (pt-techtree, pt-explorer): in the flag's sheet when the fight ended, they never saw their own win.
  it("says it in one line above a phone's tile sheet, and still shows the card after", () => {
    document.body.classList.add("hud-v2-compact");
    try {
      const menu = document.createElement("div");
      menu.id = "hud-v2-tile";
      document.body.append(menu);
      noteBattleEnd(battle(), 1_000);
      syncBattleBanner(document, true, 2_000);
      expect(shown()).toContain("Insurgent camp taken");
      expect(document.querySelector(".battle-banner-strip")).not.toBeNull();
      syncBattleBanner(document, true, 1_000 + PLACE_TAKEN_BANNER_MS);
      expect(shown()).toBeUndefined();
      menu.hidden = true;
      syncBattleBanner(document, true, 60_000);
      expect(shown()).toContain("Insurgent camp taken");
      expect(document.querySelector(".battle-banner-strip")).toBeNull();
      // A sheet that reaches up to the line has no room for it.
      menu.hidden = false;
      menu.getBoundingClientRect = () => ({ top: -1 }) as DOMRect;
      noteBattleEnd(battle({ x: 50 }), 61_000);
      syncBattleBanner(document, true, 61_000);
      expect(shown()).toBeUndefined();
    } finally {
      document.body.classList.remove("hud-v2-compact");
    }
  });

  // Six-player playtest 2027-01-03 (pt-predator): two camps fell while the Attack list was open, and no win was ever seen.
  it("keeps a place taken up longer than plain ground", () => {
    noteBattleEnd(battle(), 1_000);
    syncBattleBanner(document, true, 1_000);
    syncBattleBanner(document, true, 1_000 + BATTLE_BANNER_MS);
    expect(shown()).toContain("Insurgent camp taken");
    dismissBattleBanner();
    noteBattleEnd(battle({ place: "" }), 60_000);
    syncBattleBanner(document, true, 60_000);
    syncBattleBanner(document, true, 60_000 + BATTLE_BANNER_MS);
    expect(shown()).toBeUndefined();
  });

  // pt-oldphone, 2026-12-29: won a camp while on the map screen for over a minute and never saw it.
  it("waits minutes for the player to come back to the map", () => {
    noteBattleEnd(battle(), 1_000);
    syncBattleBanner(document, false, 2_000);
    syncBattleBanner(document, true, 5 * 60_000);
    expect(shown()).toContain("Insurgent camp taken");
  });

  // Six-player playtest 2026-12-31: three of six gave the order and never saw their battle (15 seconds after minutes of marching).
  describe("a fight that starts", () => {
    const start = (x: number, place: string, at: number): void => noteFightStart({ x, y: 6, place, odds: 0.89, endsAt: at + 15_000 }, at);

    it("is announced with its odds and a tap that shows it, until it ends", () => {
      start(5, "Insurgent camp", 1_000);
      syncBattleBanner(document, true, 2_000);
      expect(shown()).toBe("Battle joinedInsurgent campOdds were 89% · tap to see where");
      expect(document.querySelector<HTMLElement>("#battle-banner button")?.dataset.hudV2FocusX).toBe("5");
      noteBattleEnd(battle(), 15_500);
      syncBattleBanner(document, true, 15_600);
      expect(shown()).toContain("Victory");
      syncBattleBanner(document, true, 15_600 + PLACE_TAKEN_BANNER_MS);
      expect(shown()).toBeUndefined();
    });

    // Round 19 (pt-oldphone): a bar at 84% beside "Odds 75%": the odds, or the fight?
    it("says who is winning beside a bar that has no numbers", () => {
      noteFightStart({ x: 5, y: 6, place: "Insurgent camp", odds: 0.75, won: true, endsAt: 16_000 }, 1_000);
      syncBattleBanner(document, true, 14_400);
      expect(shown()).toContain("Winning");
      expect(shown()).toContain("Odds were 75%");
    });

    it("announces only the first plain tile of a sweep, and every named place", () => {
      start(5, "", 1_000);
      noteBattleEnd(battle({ place: "" }), 16_000);
      syncBattleBanner(document, true, 16_000);
      syncBattleBanner(document, true, 16_000 + BATTLE_BANNER_MS);
      start(6, "", 26_000);
      syncBattleBanner(document, true, 26_100);
      expect(shown()).toBeUndefined();
      start(7, "Hobble", 42_000);
      syncBattleBanner(document, true, 42_100);
      expect(shown()).toContain("Hobble");
    });

    it("waits for a flag's regiments to reach garrisoned ground, with regiments on", () => {
      const now = Date.now();
      const state = createInitialState();
      state.me = "me";
      state.tiles.set("5,6", { x: 5, y: 6, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED", fort: { ownerId: "ai-1", status: "active" } } as Tile);
      const combatStart = (): void => trackOwnFightStart(state, { commandId: "territory-auto:muster-march:1", target: { x: 5, y: 6 }, origin: { x: 4, y: 6 }, musterOrigin: { x: 2, y: 6 }, transitEndsAt: now + 4_000, resolvesAt: now + 19_000, result: { winChance: 0.7 } });
      combatStart();
      syncBattleBanner(document, true, now + 5_000);
      expect(shown()).toBeUndefined();
      applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
      combatStart();
      syncBattleBanner(document, true, now + 1_000);
      expect(shown()).toBeUndefined();
      syncBattleBanner(document, true, now + 5_000);
      expect(shown()).toContain("The fort");
    });

    // Six-player playtest 2026-12-31: "In two sessions I have not watched a single battle" (pt-warlord), and the same
    // from pt-techtree and pt-predator. The server sends the rounds; the banner plays them.
    it("plays a battle's rounds: both sides' strength, without rebuilding the button", () => {
      noteFightStart({ x: 5, y: 6, place: "Hobble", odds: 0.7, startsAt: 1_000, endsAt: 16_000, course: [[200, 50], [180, 30], [170, 0]], won: true }, 1_000);
      const widths = (): string[] => Array.from(document.querySelectorAll<HTMLElement>("#battle-banner .battle-fight i"), (bar) => bar.style.width);
      syncBattleBanner(document, true, 1_000);
      const button = document.querySelector("#battle-banner button");
      expect(shown()).toContain("Yours 20050 theirs");
      expect(widths()).toEqual(["100%", "100%"]);
      // Halfway to the next round the bars are halfway there: they move, they don't wait.
      syncBattleBanner(document, true, 4_375);
      expect(widths()).toEqual(["95%", "80%"]);
      syncBattleBanner(document, true, 7_750);
      expect(shown()).toContain("Yours 18030 theirs");
      expect(widths()).toEqual(["90%", "60%"]);
      syncBattleBanner(document, true, 15_000);
      expect(widths()).toEqual(["85%", "0%"]);
      expect(document.querySelector("#battle-banner button")).toBe(button);
    });

    // Six-player playtest round 18 (pt-oldphone): "Battle joined" covered "Enemy muster flag near your border".
    it("waits while a warning card is up", () => {
      const state = createInitialState();
      noteFightStart({ x: 5, y: 6, place: "Hobble", odds: 0.7, endsAt: 16_000 }, 1_000);
      state.captureAlert = { title: "Enemy muster flag near your border", detail: "", until: 5_000, tone: "warn" };
      syncRegimentBanner(state, document, true, 2_000);
      expect(shown()).toBeUndefined();
      syncRegimentBanner(state, document, true, 5_001);
      expect(shown()).toContain("Battle joined");
    });

    it("moves one line for a camp, which fights no rounds, from its odds to who wins", () => {
      const line = (won: boolean, nowMs: number): number => {
        const look = fightLookAt({ x: 5, y: 6, odds: 0.6, endsAt: 16_000, won }, nowMs);
        return look && "line" in look ? look.line : NaN;
      };
      expect(line(true, 1_000)).toBeCloseTo(0.6);
      expect(line(true, 15_000)).toBeCloseTo(0.94);
      expect(line(false, 15_000)).toBeCloseTo(0.06);
      expect(fightLookAt({ x: 5, y: 6, endsAt: 16_000 }, 1_000)).toBeUndefined();
    });

    it("shows an attack the player ordered from a standing flag too, not only a march's", () => {
      const now = Date.now();
      const state = createInitialState();
      state.me = "me";
      state.tiles.set("5,6", { x: 5, y: 6, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" } as Tile);
      applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
      trackOwnFightStart(state, { commandId: "mine-1", target: { x: 5, y: 6 }, origin: { x: 4, y: 6 }, resolvesAt: now + 15_000, result: { winChance: 0.7, attackerWon: true } });
      syncBattleBanner(document, true, now + 100);
      expect(shown()).toContain("Battle joined");
      expect(document.querySelector("#battle-banner .battle-fight.is-line")).not.toBeNull();
    });

    // Jay, six-player playtest 2027-01-01: fights with a House at high odds showed no card, only a bubble on the map.
    it("shows every attack the player orders, also right after another, while a march's sweep stays quiet", () => {
      const now = Date.now();
      const state = createInitialState();
      state.me = "me";
      for (const x of [5, 6, 7]) state.tiles.set(`${x},6`, { x, y: 6, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED" } as Tile);
      applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
      const start = (commandId: string, x: number): void =>
        trackOwnFightStart(state, { commandId, target: { x, y: 6 }, origin: { x: 4, y: 6 }, resolvesAt: now + 15_000, result: { winChance: 0.99, attackerWon: true } });
      start("mine-1", 5);
      start("territory-auto:muster-march:2", 6);
      syncBattleBanner(document, true, now + 100);
      expect(shown()).toContain("(5, 6)");
      start("mine-2", 7);
      syncBattleBanner(document, true, now + 200);
      expect(shown()).toContain("(7, 6)");
    });

    it("plays an attack with no march from its start, though the server sends its arrival as 0", () => {
      const now = Date.now();
      const state = createInitialState();
      state.me = "me";
      state.tiles.set("5,6", { x: 5, y: 6, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED" } as Tile);
      applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
      trackOwnFightStart(state, { commandId: "mine-1", target: { x: 5, y: 6 }, origin: { x: 4, y: 6 }, transitEndsAt: 0, resolvesAt: now + 15_000, result: { winChance: 0.9, battleCourse: [[200, 50], [180, 0]] } });
      syncBattleBanner(document, true, now);
      expect(shown()).toContain("Yours 20050 theirs");
    });

    it("ignores rounds it can't read", () => {
      expect(battleCourseFrom([[200, 50]])).toBeUndefined();
      expect(battleCourseFrom([[200, 50], [1, "x"]])).toBeUndefined();
      expect(battleCourseFrom([[0, 50], [0, 50]])).toBeUndefined();
    });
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

  // Six-player playtest 2027-01-01 (pt-predator): "Battle details" of a lost camp attack only repeated the loss.
  it("has its odds in the flag's battle report", () => {
    expect(fightOddsSentence(0.92, false)).toBe("Odds were 92%: bad luck.");
    expect(fightOddsSentence(0.3, true)).toBe("Odds were 30%: against the odds.");
    expect(fightOddsSentence(0.3, false)).toBe("Odds were 30%.");
    expect(fightOddsSentence(undefined, false)).toBe("");
    result({ ownershipState: "SETTLED" }, false);
    expect(Object.values(localStorage).join(" ")).toContain("Odds were 75%: bad luck. d");
  });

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
