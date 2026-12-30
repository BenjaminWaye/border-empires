// Playtest Run 5: coin rose far faster than the listed rate on return with no
// explanation. The server's WELCOME_BACK message was never shown; it now feeds
// the Chronicle's "Since you last looked" card.
import type { PersonalActivityTimeline } from "@border-empires/game-domain";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyMapPushMessage } from "../client-network/client-map-push-messages.js";
import { chronicleHeadlineHtml } from "../client-hud-v2/client-hud-v2-chronicle-headline.js";
import type { ClientState } from "../client-state/client-state.js";
import { awayLandLines, applyWelcomeBackMessage, awayDurationText, latestWelcomeBack, resetWelcomeBack, welcomeBackKey, welcomeBackLines } from "./client-welcome-back.js";

const emptyTimeline = (): PersonalActivityTimeline => ({
  playerId: "me", from: 0, to: 1_000,
  summary: { tilesClaimed: 0, tilesLost: 0, waystationsActivated: 0, townsCaptured: 0, townsLost: 0, buildingsCompleted: 0 },
  goldPlundered: 0, goldRaidedFromYou: 0, manpowerSpentAttacking: 0, cards: [], truncated: false
});

const message = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  type: "WELCOME_BACK", elapsedMs: 9 * 3_600_000, goldEarned: 1_240.7, manpowerRefilled: 300, flagsDrawn: 210, incomeCapped: false, at: 2_000, ...extra
});

describe("welcome-back summary", () => {
  beforeEach(() => resetWelcomeBack());

  it("is taken from the WELCOME_BACK push and re-renders the HUD", () => {
    let renders = 0;
    expect(applyMapPushMessage({} as ClientState, message(), () => { renders += 1; })).toBe(true);
    expect(renders).toBe(1);
    expect(latestWelcomeBack()).toMatchObject({ goldEarned: 1_240.7, manpowerRefilled: 300, flagsDrawn: 210, at: 2_000 });
  });

  it("ignores a replayed copy it already holds", () => {
    expect(applyWelcomeBackMessage(message())).toBe(true);
    expect(applyWelcomeBackMessage(message({ goldEarned: 5 }))).toBe(false);
    expect(latestWelcomeBack()?.goldEarned).toBe(1_240.7);
  });

  it("explains coin, refills and flag draws in one terse line, and the 24h limit", () => {
    applyWelcomeBackMessage(message({ incomeCapped: true, elapsedMs: 30 * 3_600_000 }));
    expect(welcomeBackLines(latestWelcomeBack())).toEqual([
      "Away 1d 6h: +1,240 coin · +300 manpower · 210 manpower to flags.",
      "Coin stopped after 24h away."
    ]);
    expect(awayDurationText(45 * 60_000)).toBe("45m");
  });

  it("leads the Since you last looked card, even when nothing else happened", () => {
    applyWelcomeBackMessage(message());
    const html = chronicleHeadlineHtml({ me: "me", timeline: emptyTimeline(), awaySince: 500, nameOf: () => undefined, welcomeBack: latestWelcomeBack() });
    expect(html).toContain("Since you last looked");
    expect(html).toContain("Away 9h: +1,240 coin · +300 manpower · 210 manpower to flags.");
    expect(html).not.toContain("v2c-headline-loss");
  });

  // Regression (fast playtest run 11, pt-oldphone): a page reloaded right after opening lost the night, so the report
  // opened with the player's own work from the evening before.
  it("is kept for the House across a reload, which cannot replace it", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) } });
    applyWelcomeBackMessage(message(), 2_000, "me");
    resetWelcomeBack();
    expect(latestWelcomeBack("me")).toMatchObject({ goldEarned: 1_240.7, elapsedMs: 9 * 3_600_000, at: 2_000 });
    // Reloaded three minutes in: the server's new summary covers those minutes only.
    resetWelcomeBack();
    expect(applyWelcomeBackMessage(message({ at: 182_000, elapsedMs: 180_000, goldEarned: 1 }), 182_000, "me")).toBe(false);
    expect(latestWelcomeBack("me")?.at).toBe(2_000);
    // Hours later, or for another House on this browser, it no longer stands in the way.
    expect(applyWelcomeBackMessage(message({ at: 7_202_000, elapsedMs: 3_600_000 }), 0, "me")).toBe(true);
    expect(latestWelcomeBack("other")).toBeUndefined();
    vi.unstubAllGlobals();
  });

  // The bulk socket gets its copy at once, the control socket after INIT with the same `at`.
  it("is saved when it came before INIT named the House, and then still yields to a stored night", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) } });
    applyWelcomeBackMessage(message(), 2_000, undefined);
    applyWelcomeBackMessage(message(), 2_000, "me");
    resetWelcomeBack();
    expect(latestWelcomeBack("me")?.at).toBe(2_000);
    resetWelcomeBack();
    applyWelcomeBackMessage(message({ at: 182_000, elapsedMs: 180_000 }), 182_000, undefined);
    expect(latestWelcomeBack("me")?.at).toBe(2_000);
    // Away a quarter of an hour is a break of its own, with its own news.
    expect(applyWelcomeBackMessage(message({ at: 1_202_000, elapsedMs: 900_000 }), 0, "me")).toBe(true);
    vi.unstubAllGlobals();
  });

  it("is kept for each contest", () => {
    expect(welcomeBackKey({ me: "me", bridgeDebugSeasonId: "s2" })).toBe("s2|me");
    expect(welcomeBackKey({ me: "", bridgeDebugSeasonId: "s2" })).toBeUndefined();
  });

  it("is not shown again once the player has read past it", () => {
    applyWelcomeBackMessage(message({ at: 400 }));
    expect(chronicleHeadlineHtml({ me: "me", timeline: emptyTimeline(), awaySince: 500, nameOf: () => undefined, welcomeBack: latestWelcomeBack() })).toBe("");
  });

  // Playtest Run 7b: three players came back after days to a report that only covered the last one.
  it("says what the whole absence cost and who took it", () => {
    resetWelcomeBack();
    const land = { tilesBefore: 140, tilesNow: 96, townsBefore: 5, townsNow: 4, takenBy: [{ playerId: "p2", tiles: 31 }, { playerId: "p3", tiles: 9 }, { playerId: 7, tiles: 2 }] };
    applyWelcomeBackMessage({ type: "WELCOME_BACK", elapsedMs: 3 * 86_400_000, at: 1, land });
    const names: Record<string, string> = { p2: "Varn", p3: "Oska" };
    expect(welcomeBackLines(latestWelcomeBack(), (id) => names[id])).toEqual(["Since you left: land 140 → 96 tiles · towns 5 → 4.", "Taken since you left by Varn (31) and Oska (9)."]);
    expect(awayLandLines({ ...land, tilesNow: 140, townsNow: 5, takenBy: [] }, () => undefined)).toEqual([]);
    // Never a raw id: it would give away which Houses are AI.
    expect(awayLandLines({ ...land, tilesNow: 140, townsNow: 5, takenBy: [{ playerId: "ai-12", tiles: 3 }] }, () => undefined)).toEqual(["Taken since you left by a rival House (3)."]);
  });

  // Six-player playtest 2026-12-29 (pt-predator): "my three regiments from yesterday were gone; nothing I read said when".
  it("says how many regiments were destroyed, and where the rest are", () => {
    applyWelcomeBackMessage(message({ regimentsLost: 3 }));
    expect(welcomeBackLines(latestWelcomeBack())).toContain("3 regiments destroyed.");
    const html = chronicleHeadlineHtml({ me: "me", timeline: emptyTimeline(), awaySince: 500, nameOf: () => undefined, welcomeBack: latestWelcomeBack(), regiments: "2 ready · 1 on a flag" });
    expect(html).toContain("Your regiments: 2 ready · 1 on a flag.");
  });
});
