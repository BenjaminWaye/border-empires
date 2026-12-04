import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { combatResultLostOrigin, focusFromAlert, recordOffCardAlert } from "../client-alerts/client-alerts.js";
import { isMusterAdvanceCommandId } from "../client-siege-tracking/client-siege-tracking.js";
import { recordMusterCombatReport, type CombatReportAlert } from "../client-muster-combat-reports/client-muster-combat-reports.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";

/**
 * The map marker a fight's result raises on its tile: a win was recorded off the alert card, so after the
 * battle screen closed on Confirm it reached only the Chronicle (first-15 r4, pt-warlord). Claims and
 * garrisons have their own confirmations (client-claim-confirm.ts); undefined for those.
 */
export const combatResultMarkerLabel = (msg: Record<string, unknown>, defenderOwnerId: string | undefined): string | undefined => {
  if (msg.attackType === "SETTLE" || !defenderOwnerId) return undefined;
  return msg.attackerWon ? "Victory" : "Beaten back";
};

/**
 * A lost fight that gets a "Beaten back" marker on its tile reports there, not on the alert card that covered
 * the map on top of it (owner, 2026-12-04): a lost launch tile gets its own marker, and the result is recorded
 * off-card for the battle screen. Shared by the server result, the predicted reveal and its finalize.
 * Returns false (and does nothing) for anything else, which keeps its card.
 */
export const reportCombatLossOnMap = (
  state: Partial<Pick<ClientState, "offCardAlert">>,
  msg: Record<string, unknown>,
  defenderOwnerId: string | undefined,
  alert: { title: string; detail: string; tone: "success" | "warn"; manpowerLoss?: number }
): boolean => {
  const target = msg.target as { x: number; y: number } | undefined;
  if (alert.tone !== "warn" || !target || !combatResultMarkerLabel(msg, defenderOwnerId)) return false;
  recordOffCardAlert(state, alert.title, alert.detail, "warn", alert.manpowerLoss, target);
  showActionMarker(target.x, target.y, "Beaten back");
  const origin = msg.origin as { x: number; y: number } | undefined;
  if (origin && combatResultLostOrigin(msg)) showActionMarker(origin.x, origin.y, "Launch tile lost");
  return true;
};

/** A predicted fight's result as it is finalized (client-action-flow.ts): the feed, then its marker or card. */
export const announcePredictedCombatOutcome = (
  state: Pick<ClientState, "capture"> & Partial<Pick<ClientState, "offCardAlert">>,
  msg: Record<string, unknown>,
  targetOwnerBefore: string | undefined,
  alert: CombatReportAlert,
  deps: {
    pushFeed: (msg: string, type: "combat", severity: "success" | "info" | "warn") => void;
    showCaptureAlert: (title: string, detail: string, tone: "success" | "warn", manpowerLoss?: number) => void;
  }
): void => {
  const fromMuster = Boolean(state.capture?.fromMusterAdvance);
  deps.pushFeed(alert.detail, "combat", alert.tone === "success" ? "success" : fromMuster ? "info" : "warn");
  const defenderOwnerId = typeof msg.defenderOwnerId === "string" ? msg.defenderOwnerId : targetOwnerBefore;
  if (!reportCombatLossOnMap(state, msg, defenderOwnerId, alert) && !fromMuster) deps.showCaptureAlert(alert.title, alert.detail, alert.tone, alert.manpowerLoss);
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
  if (flagKey) recordMusterCombatReport(state, msg, flagKey, resultAlert);
  // A flag fight that cost the tile it launched from reports like a manual one: otherwise the only sign was the
  // "Under attack · 1 tile lost" banner, with no reason (2026-11-28 playtest); since 2026-12-04 that report is the
  // "Launch tile lost" marker (reportCombatLossOnMap). Only the flag's own auto-fire stays in the feed.
  const quiet = Boolean(flagKey) && isMusterAdvanceCommandId(msg.commandId) && !combatResultLostOrigin(msg);
  const defenderOwnerId = typeof msg.defenderOwnerId === "string" ? msg.defenderOwnerId : context.targetTileBefore?.ownerId;
  const markerLabel = combatResultMarkerLabel(msg, defenderOwnerId);
  const markerOnlyLoss = Boolean(target && markerLabel && resultAlert.tone === "warn");
  if (!predictedAlreadyShown && !silentExpandSuccess && firstShowingOfCombatResult(state, msg.commandId)) {
    deps.appendFeedEntry({
      title: resultAlert.title, text: resultAlert.detail, type: "combat",
      severity: resultAlert.tone === "success" ? "success" : "warn", at: Date.now(), ...(quiet || markerOnlyLoss ? { feedOnly: true } : {}),
      ...(typeof resultAlert.focusX === "number" && typeof resultAlert.focusY === "number"
        ? { focusX: resultAlert.focusX, focusY: resultAlert.focusY, actionLabel: resultAlert.actionLabel ?? "Center" } : {})
    });
    if (!reportCombatLossOnMap(state, msg, defenderOwnerId, resultAlert)) {
      if (!quiet) deps.showCaptureAlert(resultAlert.title, resultAlert.detail, resultAlert.tone, resultAlert.manpowerLoss, focusFromAlert(resultAlert));
      if (target && markerLabel) showActionMarker(target.x, target.y, markerLabel);
    }
  }
  return { resultAlert, resultTargetKey };
};
