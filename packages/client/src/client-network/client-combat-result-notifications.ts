import { REGIMENT_SIZE } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { combatResultLostOrigin, focusFromAlert, pushFeedEntry, recordOffCardAlert, type FeedMutableState } from "../client-alerts/client-alerts.js";
import { isMusterAdvanceCommandId } from "../client-siege-tracking/client-siege-tracking.js";
import { recordMusterCombatReport, type CombatReportAlert } from "../client-muster-combat-reports/client-muster-combat-reports.js";
import { LOST_FIGHT_LABEL, showActionMarker, showWinMarker } from "../client-action-markers/client-action-markers.js";
import { battlePlace } from "../client-battle-banner/client-battle-place.js";
import { fightOddsSentence, noteBattleEnd, takeFightOdds } from "../client-battle-banner/client-battle-banner.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { noteBattleCoinWon, recentBattleMarkerLabel } from "../client-regiments/client-regiments-battle-alerts.js";
import { isPlanetaryDefenseCampTile, planetaryDefenseCampKind } from "../client-planetary-defense-style.js";
import { noteRegionAttackResult } from "../client-region-attack/client-region-attack.js";
import { recordMarchStrike } from "../client-march-summary/client-march-summary.js";

const coinWonSuffix = (msg: Record<string, unknown>): string => {
  const coin = msg.attackerWon && typeof msg.pillagedGold === "number" ? Math.round(msg.pillagedGold) : 0;
  return coin > 0 ? ` · +${coin} coin` : "";
};

/**
 * The map marker a fight's result raises on its tile: a win was recorded off the alert card, so after the
 * battle screen closed on Confirm it reached only the Chronicle (first-15 r4, pt-warlord). Claims and
 * garrisons have their own confirmations (client-claim-confirm.ts); undefined for those.
 */
export const combatResultMarkerLabel = (msg: Record<string, unknown>, defenderOwnerId: string | undefined, targetTileBefore?: Tile): string | undefined => {
  if (msg.attackType === "SETTLE" || !defenderOwnerId) return undefined;
  const loss = typeof msg.manpowerDelta === "number" ? Math.round(-msg.manpowerDelta) : 0;
  if (!msg.attackerWon) return `${LOST_FIGHT_LABEL}${loss > 0 ? ` · −${loss} MP` : ""}`;
  const camp = targetTileBefore !== undefined && isPlanetaryDefenseCampTile(targetTileBefore) && planetaryDefenseCampKind(targetTileBefore) === "outpost";
  // A Settlement's people leave with their House, so taking one wins no town.
  const town = targetTileBefore?.town && targetTileBefore.town.populationTier !== "SETTLEMENT" ? targetTileBefore.town : undefined;
  // Razed on capture (simulation captured-structures rule): the land beyond it leaves its owner's reach.
  const beacon = targetTileBefore?.economicStructure?.type === "RELAY_BEACON" && targetTileBefore.economicStructure.status !== "under_construction";
  return `${targetTileBefore?.afc ? "AFC captured" : camp ? "Camp taken" : town ? `${town.name || "Town"} taken` : beacon ? "Relay Beacon destroyed" : "Victory"}${coinWonSuffix(msg)}`;
};

/**
 * The prizes worth more than a tile: their marker looks like a win (fast playtest run 9, pt-predator), and a march
 * that ends on one leads with it ("March: +3 tiles" hid a destroyed beacon in run 13, pt-warlord).
 */
const PRIZE_LABEL = /^(AFC captured|Relay Beacon destroyed|[^·]+ taken)( ·|$)/; // "Camp taken", "Lothlenvale taken · +10 coin"
export const isPrizeLabel = (label: string): boolean => PRIZE_LABEL.test(label);

/**
 * A lost fight with a "Beaten back" marker on its tile reports there, not on the alert card that covered the
 * map on top of it (owner, 2026-12-04); a lost launch tile is part of that same defeat and gets no marker of its
 * own. The tile to mark, or undefined for anything that keeps its card. Its feed entry must be feedOnly, or
 * the feed mirror (client-feed-alert-surface.ts) puts the card back.
 */
export const markerReportedLossTarget = (
  msg: Record<string, unknown>,
  defenderOwnerId: string | undefined,
  alert: { tone: "success" | "warn" }
): { x: number; y: number; label: string } | undefined => {
  const target = msg.target as { x: number; y: number } | undefined;
  const label = combatResultMarkerLabel(msg, defenderOwnerId);
  return alert.tone === "warn" && target && label ? { x: target.x, y: target.y, label } : undefined;
};

/**
 * Marks the loss on its tile. A fight the player launched is also recorded off-card for the battle screen; a
 * flag's own auto-fire is not, so it cannot take that one slot from a fight the player is watching.
 */
const reportCombatLossOnMap = (
  state: Partial<Pick<ClientState, "offCardAlert">>,
  target: { x: number; y: number },
  label: string,
  alert: CombatReportAlert,
  flagAutoFire: boolean
): void => {
  if (!flagAutoFire) recordOffCardAlert(state, alert.title, alert.detail, "warn", alert.manpowerLoss, target);
  showActionMarker(target.x, target.y, recentBattleMarkerLabel(target.x, target.y) ?? label);
};

/** A predicted fight's result as it is finalized (client-action-flow.ts): the feed, then its marker or card. */
export const announcePredictedCombatOutcome = (
  state: FeedMutableState & Pick<ClientState, "capture"> & Partial<Pick<ClientState, "offCardAlert">>,
  msg: Record<string, unknown>,
  targetOwnerBefore: string | undefined,
  alert: CombatReportAlert,
  deps: { showCaptureAlert: (title: string, detail: string, tone: "success" | "warn", manpowerLoss?: number) => void }
): void => {
  const fromMuster = Boolean(state.capture?.fromMusterAdvance);
  const defenderOwnerId = typeof msg.defenderOwnerId === "string" ? msg.defenderOwnerId : targetOwnerBefore;
  const lossTarget = markerReportedLossTarget(msg, defenderOwnerId, alert);
  pushFeedEntry(state, {
    text: alert.detail, type: "combat", severity: alert.tone === "success" ? "success" : fromMuster ? "info" : "warn",
    at: Date.now(), ...(lossTarget ? { feedOnly: true } : {})
  });
  if (lossTarget) reportCombatLossOnMap(state, lossTarget, lossTarget.label, alert, fromMuster);
  else if (!fromMuster) deps.showCaptureAlert(alert.title, alert.detail, alert.tone, alert.manpowerLoss);
};

type CombatFeedEntry = {
  title: string; text: string; type: "combat"; severity: "success" | "warn"; at: number;
  focusX?: number; focusY?: number; actionLabel?: string;
  /** Never mirrored onto the alert card: flag fights (muster combat reports) and losses their map marker reports. */
  feedOnly?: true;
};
interface CombatNotificationDeps {
  keyFor: (x: number, y: number) => string;
  combatResolutionAlert: (msg: Record<string, unknown>, context: { targetTileBefore: Tile | undefined; originTileBefore: Tile | undefined }) => CombatReportAlert;
  wasPredictedCombatAlreadyShown: (revealed: ClientState["revealedPredictedCombatByKey"], key: string, title: string, detail: string) => boolean;
  appendFeedEntry: (entry: CombatFeedEntry) => void;
  showCaptureAlert: (title: string, detail: string, tone: "success" | "warn", loss?: number, focus?: { x: number; y: number; actionLabel?: string }) => void;
}

// Results already shown, by commandId. An attack's result is shown even when it no longer matches the dispatch
// slot (client-unmatched-combat-result.ts), so a copy delivered again (a reconnect resend) must not show twice.
// Kept per state object, so a new session (and every test's fresh state) starts empty.
const SHOWN_RESULT_CAP = 256;
const shownResultIdsByState = new WeakMap<object, Set<string>>();
/** True the first time a commandId's result is seen; results without one always count as new. */
export const firstShowingOfCombatResult = (state: object, commandId: unknown): boolean => {
  if (typeof commandId !== "string" || !commandId) return true;
  let shownResultIds = shownResultIdsByState.get(state);
  if (!shownResultIds) shownResultIdsByState.set(state, (shownResultIds = new Set()));
  if (shownResultIds.has(commandId)) return false;
  shownResultIds.add(commandId);
  if (shownResultIds.size > SHOWN_RESULT_CAP) shownResultIds.delete(shownResultIds.values().next().value as string);
  return true;
};

/** With regiments on, a fight over garrisoned ground ends on the battle banner (client-battle-banner.ts). */
const noteBannerBattle = (state: ClientState, msg: Record<string, unknown>, tile: Tile | undefined, defenderOwnerId: string | undefined, odds: number | undefined, flagKey: string | undefined): void => {
  if (!flagsFillFromRegimentsOnly() || msg.attackType === "EXPAND" || msg.attackType === "SETTLE" || !tile || tile.ownershipState !== "SETTLED" || !defenderOwnerId || defenderOwnerId === state.me) return;
  const loss = typeof msg.manpowerDelta === "number" ? Math.max(0, Math.round(-msg.manpowerDelta)) : 0;
  const flag = flagKey ? state.tiles.get(flagKey)?.muster : undefined;
  const again = !msg.attackerWon && flag?.ownerId === state.me && flag.mode === "MARCH" && flag.amount - loss >= REGIMENT_SIZE / 2;
  noteBattleEnd({
    x: tile.x, y: tile.y, end: msg.attackerWon ? "won" : "lost", place: battlePlace(tile),
    loss,
    coin: msg.attackerWon && typeof msg.pillagedGold === "number" ? Math.max(0, Math.round(msg.pillagedGold)) : 0,
    ...(again ? { again } : {}),
    odds
  });
};

/** Keep automatic flag reports available for review without interrupting commands. */
export const notifyCombatResult = (
  state: ClientState, msg: Record<string, unknown>,
  context: { targetTileBefore: Tile | undefined; originTileBefore: Tile | undefined },
  flagKey: string | undefined, deps: CombatNotificationDeps
): { resultAlert: CombatReportAlert; resultTargetKey: string } => {
  const resultAlert = deps.combatResolutionAlert(msg, context);
  const target = msg.target as { x: number; y: number } | undefined;
  const resultTargetKey = target ? deps.keyFor(target.x, target.y) : "";
  const predictedAlreadyShown = Boolean(
    (state.pendingCombatReveal && state.pendingCombatReveal.targetKey === resultTargetKey &&
      state.pendingCombatReveal.revealed && state.pendingCombatReveal.title === resultAlert.title &&
      state.pendingCombatReveal.detail === resultAlert.detail) ||
    (resultTargetKey && deps.wasPredictedCombatAlreadyShown(state.revealedPredictedCombatByKey, resultTargetKey, resultAlert.title, resultAlert.detail))
  );
  const silentExpandSuccess = Boolean(state.capture?.silent && msg.attackType === "EXPAND" && resultAlert.tone === "success");
  // A lost fight's details only repeated the loss (six-player playtest 2027-01-01, pt-predator): the odds say why.
  const odds = target ? takeFightOdds(target) : undefined;
  const oddsText = msg.attackType === "ATTACK" ? fightOddsSentence(odds, msg.attackerWon === true) : "";
  if (flagKey) recordMusterCombatReport(state, msg, flagKey, oddsText ? { ...resultAlert, detail: `${oddsText} ${resultAlert.detail}` } : resultAlert);
  // A flag fight that cost the tile it launched from interrupts like a manual one (2026-11-28 playtest): when it
  // was a defended fight, that is now its "Beaten back" marker (owner, 2026-12-04), else the card.
  // Only the flag's own auto-fire that kept its launch tile stays in the feed.
  const quiet = Boolean(flagKey) && isMusterAdvanceCommandId(msg.commandId) && !combatResultLostOrigin(msg);
  const defenderOwnerId = typeof msg.defenderOwnerId === "string" ? msg.defenderOwnerId : context.targetTileBefore?.ownerId;
  const markerLabel = combatResultMarkerLabel(msg, defenderOwnerId, context.targetTileBefore);
  const lossTarget = markerReportedLossTarget(msg, defenderOwnerId, resultAlert);
  const firstShowing = firstShowingOfCombatResult(state, msg.commandId);
  if (firstShowing) noteBannerBattle(state, msg, context.targetTileBefore, defenderOwnerId, odds, flagKey);
  if (!predictedAlreadyShown && !silentExpandSuccess && firstShowing) {
    deps.appendFeedEntry({
      title: resultAlert.title, text: resultAlert.detail, type: "combat",
      severity: resultAlert.tone === "success" ? "success" : "warn", at: Date.now(), ...(quiet || lossTarget ? { feedOnly: true } : {}),
      ...(typeof resultAlert.focusX === "number" && typeof resultAlert.focusY === "number"
        ? { focusX: resultAlert.focusX, focusY: resultAlert.focusY, actionLabel: resultAlert.actionLabel ?? "Center" } : {})
    });
    if (lossTarget) reportCombatLossOnMap(state, lossTarget, lossTarget.label, resultAlert, Boolean(flagKey) && isMusterAdvanceCommandId(msg.commandId));
    else {
      if (!quiet) deps.showCaptureAlert(resultAlert.title, resultAlert.detail, resultAlert.tone, resultAlert.manpowerLoss, focusFromAlert(resultAlert));
      if (target && markerLabel) {
        // A regiment battle's marker says what it lost; the coin won is only in this result. Whichever of the two
        // comes second (the battle's report, as the server sends them) shows both.
        const battleLabel = recentBattleMarkerLabel(target.x, target.y);
        if (!battleLabel) noteBattleCoinWon(target.x, target.y, coinWonSuffix(msg));
        showWinMarker(target.x, target.y, battleLabel ? `${battleLabel}${coinWonSuffix(msg)}` : markerLabel, undefined, isPrizeLabel(markerLabel));
      }
    }
  }
  // A march's strikes stay quiet above; its totals are announced once, when the march ends (client-march-summary.ts).
  // Last, because a march that waited for this result reports here, and its marker must be the one left showing.
  recordMarchStrike(state, flagKey, msg, context.targetTileBefore, (before) => {
    const label = msg.attackerWon === true ? combatResultMarkerLabel(msg, defenderOwnerId, before) : undefined;
    return label && isPrizeLabel(label) ? label : undefined;
  });
  noteRegionAttackResult(state, resultTargetKey, msg.attackerWon === true);
  return { resultAlert, resultTargetKey };
};
