// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { FIGHT_RESULT_READ_MS, resetActionMarkers, showWinMarker } from "../client-action-markers/client-action-markers.js";
import type { ClientState } from "../client-state/client-state.js";
import { GUIDE_ALERT_YIELD_CLASS, syncGuideCardAlertYield } from "../client-tutorial-guide/tutorial-guide-alert-yield.js";
import { integrityDropTipVisible } from "../client-hud-v2/client-hud-v2-integrity-tip.js";
import { scoutReportCardVisible } from "../client-scout-drone/client-scout-drone-hud.js";
import { watchingOwnFight } from "./client-watching-fight.js";

const strikes = (isExpand: boolean, resolvesAt: number) =>
  ({ outgoingMusterAttacksByTile: new Map([["4,5", { isExpand, resolvesAt }]]) }) as unknown as Pick<ClientState, "outgoingMusterAttacksByTile">;

// Six-player playtest 2026-12-31, pt-warlord and pt-oldphone: cards and tips lay over the fight they were watching.
describe("the map while the player's own fight is on it", () => {
  beforeEach(() => resetActionMarkers());

  it("counts a fight until it ends, not land being claimed", () => {
    expect(watchingOwnFight(strikes(false, 2_000), 1_000)).toBe(true);
    expect(watchingOwnFight(strikes(false, 2_000), 2_001)).toBe(false);
    expect(watchingOwnFight(strikes(true, 2_000), 1_000)).toBe(false);
    expect(watchingOwnFight(undefined, 1_000)).toBe(false);
  });

  it("counts its result until it could be read", () => {
    const now = Date.now();
    showWinMarker(4, 5, "Victory");
    expect(watchingOwnFight(strikes(false, 0), now)).toBe(true);
    expect(watchingOwnFight(strikes(false, 0), now + FIGHT_RESULT_READ_MS + 1_000)).toBe(false);
  });

  it("hides the guide's card meanwhile, and brings it back", () => {
    document.body.innerHTML = '<div id="tutorial-guide-root"></div>';
    const hidden = () => document.getElementById("tutorial-guide-root")!.classList.contains(GUIDE_ALERT_YIELD_CLASS);
    syncGuideCardAlertYield(document, true);
    expect(hidden()).toBe(true);
    syncGuideCardAlertYield(document, false);
    expect(hidden()).toBe(false);
  });
});

describe("what waits for the fight", () => {
  beforeEach(() => resetActionMarkers());

  it("holds a drone's report and the Integrity tip until it ends", () => {
    const report = { scoutDroneFlight: undefined, scoutDronePicking: { active: false }, scoutDroneReport: { at: 1_000 } };
    const showing = (nowMs: number) => scoutReportCardVisible({ ...report, ...strikes(false, 2_000) } as never, nowMs);
    expect([showing(1_500), showing(2_500)]).toEqual([false, true]);
    const tip = (nowMs: number) => integrityDropTipVisible({ at: 1_000 } as never, { nowMs, canSee: true, activePanel: null, fights: strikes(false, 2_000) }, { at: undefined, shownFrom: undefined, dismissed: false });
    expect([tip(1_500), tip(2_500)]).toEqual([false, true]);
  });
});
