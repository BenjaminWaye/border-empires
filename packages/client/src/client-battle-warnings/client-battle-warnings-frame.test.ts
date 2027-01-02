// @vitest-environment happy-dom
// Regression (six-player playtest 2027-01-02, pt-grandparent): a red "Under attack" stood over the player's own Victory.
import { afterEach, expect, it } from "vitest";
import { PLACE_TAKEN_BANNER_MS, dismissBattleBanner, noteBattleEnd, syncBattleBanner, victoryShowing } from "../client-battle-banner/client-battle-banner.js";

afterEach(() => dismissBattleBanner());

it("a won battle on the banner holds the Under attack warning back, a lost one doesn't", () => {
  document.body.innerHTML = '<div class="hud-v2-top"><div id="hud-v2-bar"></div></div>';
  const now = Date.now();
  expect(victoryShowing(now)).toBe(false);
  noteBattleEnd({ x: 5, y: 6, end: "won", place: "Brassspire Span", loss: 1, coin: 10 }, now);
  syncBattleBanner(document, true, now);
  expect(victoryShowing(now + 1)).toBe(true);
  expect(victoryShowing(now + 1, now - 5_000)).toBe(true);
  expect(victoryShowing(now + 5_000, now + 4_000)).toBe(false); // a new attack is said at once
  expect(victoryShowing(now + PLACE_TAKEN_BANNER_MS)).toBe(false);
  dismissBattleBanner();
  noteBattleEnd({ x: 5, y: 6, end: "lost", place: "Brassspire Span", loss: 1, coin: 0 }, now);
  syncBattleBanner(document, true, now);
  expect(victoryShowing(now + 1)).toBe(false);
});
