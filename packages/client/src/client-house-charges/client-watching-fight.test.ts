// @vitest-environment happy-dom
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { FIGHT_RESULT_READ_MS, resetActionMarkers, showWinMarker } from "../client-action-markers/client-action-markers.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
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

  // Six-player playtest 2027-01-01, pt-predator: between two fights the guide's card came back over the town under attack.
  it("counts an army regrouping between two fights of its march", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: Date.now(), regiments: [] });
    const muster = { ownerId: "regroup-me", mode: "MARCH", amount: 100, updatedAt: 0, regroupUntil: 90_000 };
    const army = { me: "regroup-me", tiles: new Map([["4,5", { x: 4, y: 5, ownerId: "regroup-me", muster }]]) } as unknown as Pick<ClientState, "tiles" | "me">;
    expect(watchingOwnFight(army, 40_000)).toBe(true);
    expect(watchingOwnFight(army, 90_001)).toBe(false);
    resetClientRegiments();
  });

  it("counts its result until it could be read", () => {
    const now = Date.now();
    showWinMarker(4, 5, "Victory");
    expect(watchingOwnFight(strikes(false, 0), now)).toBe(true);
    expect(watchingOwnFight(strikes(false, 0), now + FIGHT_RESULT_READ_MS + 1_000)).toBe(false);
  });

  // Six-player playtest round 18 (pt-oldphone): a tip over the target list over the guide's card; the tap on the camp was lost.
  it("counts ordering an army: picking its target or its start, and reading the march card", () => {
    const idle = { ...strikes(false, 0), musterMarchTargeting: { active: false }, marchOriginPicking: { active: false }, pendingArrowGestureConfirm: undefined };
    const watching = (extra: Record<string, unknown>) => watchingOwnFight({ ...idle, ...extra } as unknown as ClientState, 1_000);
    expect(watching({})).toBe(false);
    expect(watching({ musterMarchTargeting: { active: true } })).toBe(true);
    expect(watching({ marchOriginPicking: { active: true } })).toBe(true);
    expect(watching({ pendingArrowGestureConfirm: {} })).toBe(true);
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
