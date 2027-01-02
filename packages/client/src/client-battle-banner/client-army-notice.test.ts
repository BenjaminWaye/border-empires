// @vitest-environment happy-dom
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createInitialMusterCaptureLabelState, handleMusterCaptureMessage } from "../client-muster-capture/client-muster-capture.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { ARMY_LOSS_MS, ARMY_WAITING_MS, noRegimentsLeftText, resetArmyNotices, watchWaitingArmies } from "./client-army-notice.js";
import { PLACE_TAKEN_BANNER_MS, dismissBattleBanner, noteBattleEnd, syncBattleBanner } from "./client-battle-banner.js";

beforeEach(() => {
  document.body.innerHTML = '<div class="hud-v2-top"><div id="hud-v2-bar"></div></div>';
  dismissBattleBanner();
  resetArmyNotices();
});
afterEach(() => resetClientRegiments());

const shown = (): string | undefined => {
  const slot = document.getElementById("battle-banner");
  return slot && !slot.hidden ? slot.textContent ?? "" : undefined;
};
const lose = (regiments: number, fellBack = 0): void => {
  handleMusterCaptureMessage({ type: "MUSTER_LOST", x: 107, y: 144, amount: regiments * 100, regiments, fellBack, byPlayerId: "barbarian-1" }, { ...createInitialMusterCaptureLabelState(), playerNames: new Map() }, () => {}, () => {}, 1_000);
};

// Six-player playtest 2027-01-01 (pt-warlord): "my whole army was dead without so much as a telegram".
describe("an army that was destroyed", () => {
  it("goes by itself once read when its regiments only fell back", () => {
    lose(0, 4);
    syncBattleBanner(document, true, 60_000);
    expect(shown()).toContain("Army beaten");
    syncBattleBanner(document, true, 60_000 + ARMY_LOSS_MS);
    expect(shown()).toBeUndefined();
  });

  it("is said until the player taps it, behind a battle's end", async () => {
    lose(3);
    syncBattleBanner(document, false, 2_000);
    expect(shown()).toBeUndefined();
    syncBattleBanner(document, true, 60 * 60_000);
    expect(shown()).toBe("Army destroyed3 regiments lost to InsurgentsThey struck it at (107, 144) · a bigger army holds better");
    expect(document.querySelector<HTMLElement>("#battle-banner button")?.dataset.hudV2FocusX).toBe("107");
    const now = 2 * 60 * 60_000;
    noteBattleEnd({ x: 5, y: 6, end: "won", place: "Insurgent camp", loss: 1, coin: 0 }, now);
    syncBattleBanner(document, true, now);
    expect(shown()).toContain("Victory");
    syncBattleBanner(document, true, now + PLACE_TAKEN_BANNER_MS);
    expect(shown()).toContain("Army destroyed");
    document.querySelector<HTMLElement>("#battle-banner button")!.click();
    await new Promise((done) => setTimeout(done, 1));
    syncBattleBanner(document, true, now + PLACE_TAKEN_BANNER_MS + 1);
    expect(shown()).toBeUndefined();
  });

  it("says an army that was beaten is falling back", () => {
    lose(1, 2);
    syncBattleBanner(document, true, 2_000);
    expect(shown()).toBe("Army beaten2 regiments falling back, 1 lost · by InsurgentsBeaten at (107, 144) · they refill at home");
    resetArmyNotices();
    lose(0, 2);
    expect(noRegimentsLeftText(2_000)).toBeUndefined();
  });

  it("is why the House has none left, and a flag without regiments is no army", () => {
    lose(0);
    syncBattleBanner(document, true, 2_000);
    expect(shown()).toBeUndefined();
    expect(noRegimentsLeftText(2_000)).toBeUndefined();
    lose(3);
    expect(noRegimentsLeftText(2_000)).toBe("None left · 3 lost to Insurgents");
  });
});

// The same round (pt-predator): eight regiments stopped a tile from a town and only the tracker knew.
describe("an army that waits for regiments", () => {
  const world = (extra: object = {}) => ({
    me: "me",
    tiles: new Map([["5,6", { x: 5, y: 6, muster: { ownerId: "me", amount: 100, mode: "MARCH", targetX: 6, targetY: 6, setAt: 1, updatedAt: 1, insufficientManpower: true, regimentWait: { x: 6, y: 6, regiments: 2 }, regiments: [{ id: "a", homeX: 1, homeY: 1, size: 100 }], ...extra } }]])
  }) as unknown as Parameters<typeof watchWaitingArmies>[0];

  it("is said once per stop, for a while", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: Date.now(), regiments: [] });
    watchWaitingArmies(world());
    syncBattleBanner(document, true, 1_000);
    expect(shown()).toContain("Army waitingNeeds 2 regiments, 1 here");
    syncBattleBanner(document, true, 1_000 + ARMY_WAITING_MS);
    expect(shown()).toBeUndefined();
    watchWaitingArmies(world());
    syncBattleBanner(document, true, 50_000);
    expect(shown()).toBeUndefined();
  });

  // Six-player playtest 2027-01-02 (pt-warlord): "nothing on the map says it's waiting; you have to open the flag".
  it("says who is still on the way, and its tap shows the target", () => {
    const now = Date.now();
    const training = (id: string) => ({ id, homeX: 1, homeY: 1, size: 100, status: "TRAINING" as const, readyAt: now + 30_000, forFlagX: 5, forFlagY: 6 });
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: now, regiments: [training("t1"), training("t2")] });
    watchWaitingArmies(world());
    syncBattleBanner(document, true, 1_000);
    expect(shown()).toContain("Army at the gates1 here, 2 more on the way");
    expect(document.querySelector<HTMLElement>("#battle-banner button")?.dataset.hudV2FocusX).toBe("6");
  });

  it("goes as soon as the army moves on", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: Date.now(), regiments: [] });
    watchWaitingArmies(world());
    watchWaitingArmies(world({ insufficientManpower: undefined }));
    syncBattleBanner(document, true, 1_000);
    expect(shown()).toBeUndefined();
  });
});
