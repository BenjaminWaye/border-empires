// @vitest-environment happy-dom
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { dismissBattleBanner, syncBattleBanner } from "../client-battle-banner/client-battle-banner.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { createInitialState } from "../client-state/client-state.js";
import { announceBeatenStrikes } from "./client-beaten-strike.js";
import { battleWarningView, createBattleWarningStore, recordTilesTakenBack, syncIncomingAttacks } from "./client-battle-warnings.js";

const NOW = 1_800_000_000_000;

// Six-player playtest 2027-01-01 (pt-grandparent): a camp struck the army beside it, lost and fell. The screen said
// "Under attack · Insurgents · 1 taken" in red, and no victory.
describe("a strike on the player that fails", () => {
  beforeEach(resetActionMarkers);

  const struck = () => {
    const state = createInitialState();
    state.me = "me";
    const store = createBattleWarningStore();
    state.incomingAttacksByTile.set("9,6", { attackerName: "Insurgents", attackerId: "barbarian-1", resolvesAt: NOW + 15_000, fromX: 10, fromY: 6 });
    syncIncomingAttacks(store, state, NOW);
    return { state, store };
  };
  const fall = (store: ReturnType<typeof createBattleWarningStore>, at: { x: number; y: number }, nowMs: number, ownershipState: "SETTLED" | "FRONTIER" = "SETTLED") => {
    const previous = () => ({ ownerId: "barbarian-1", ownershipState });
    announceBeatenStrikes(store, { me: "me", domainIds: [], tiles: new Map(), joinSeasonId: "" }, [at], previous, () => "me", nowMs);
    recordTilesTakenBack(store, "me", [at], previous, () => "me");
  };

  it("reads as the win it is", () => {
    const { state, store } = struck();
    expect(battleWarningView(store, state, NOW)?.title).toBe("Under attack");
    state.incomingAttacksByTile.clear();
    fall(store, { x: 10, y: 6 }, NOW + 15_000);
    expect(pendingActionMarkers().map((m) => [m.label, m.win])).toEqual([["Attack beaten · Camp taken · +10 coin", true]]);
    expect(battleWarningView(store, state, NOW + 15_000)).toMatchObject({ title: "Attack beaten", won: true, detail: "Insurgents · 1 taken" });
  });

  it("gets the Victory banner of a camp attacked, with regiments on", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments: [] });
    document.body.innerHTML = '<div><div id="hud-v2-bar"></div></div>';
    const { state, store } = struck();
    state.incomingAttacksByTile.clear();
    fall(store, { x: 10, y: 6 }, NOW + 15_000);
    syncBattleBanner(document, true, NOW + 15_000);
    expect(document.getElementById("battle-banner")?.textContent).toMatch(/^VictoryInsurgent camp takenTheir attack failed · \+10 coin$/);
    expect(battleWarningView(store, state, NOW + 15_000)).toBeUndefined();
    dismissBattleBanner();
    resetClientRegiments();
  });

  it("says nothing of other tiles won, or of ones won long after", () => {
    const { store } = struck();
    fall(store, { x: 12, y: 6 }, NOW + 15_000);
    fall(store, { x: 10, y: 6 }, NOW + 60_000);
    expect(pendingActionMarkers()).toHaveLength(0);
  });
});
