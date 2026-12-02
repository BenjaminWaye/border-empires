import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { combatResultLostOrigin, focusFromAlert } from "../client-alerts/client-alerts.js";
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

type CombatFeedEntry = {
  title: string; text: string; type: "combat"; severity: "success" | "warn"; at: number;
  focusX?: number; focusY?: number; actionLabel?: string;
  /** Flag-driven fights report via muster combat reports, never the alert card. */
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
  // A flag fight that cost the tile it launched from interrupts like a manual one: otherwise the only sign was the
  // "Under attack · 1 tile lost" banner, with no reason (2026-11-28 playtest).
  // Only the flag's own auto-fire stays in the feed: a manual attack the flag paid for still gets its card.
  const quiet = Boolean(flagKey) && isMusterAdvanceCommandId(msg.commandId) && !combatResultLostOrigin(msg);
  if (!predictedAlreadyShown && !silentExpandSuccess && firstShowingOfCombatResult(state, msg.commandId)) {
    deps.appendFeedEntry({
      title: resultAlert.title, text: resultAlert.detail, type: "combat",
      severity: resultAlert.tone === "success" ? "success" : "warn", at: Date.now(), ...(quiet ? { feedOnly: true } : {}),
      ...(typeof resultAlert.focusX === "number" && typeof resultAlert.focusY === "number"
        ? { focusX: resultAlert.focusX, focusY: resultAlert.focusY, actionLabel: resultAlert.actionLabel ?? "Center" } : {})
    });
    if (!quiet) deps.showCaptureAlert(resultAlert.title, resultAlert.detail, resultAlert.tone, resultAlert.manpowerLoss, focusFromAlert(resultAlert));
    const defenderOwnerId = typeof msg.defenderOwnerId === "string" ? msg.defenderOwnerId : context.targetTileBefore?.ownerId;
    const markerLabel = combatResultMarkerLabel(msg, defenderOwnerId);
    if (target && markerLabel) showActionMarker(target.x, target.y, markerLabel);
  }
  return { resultAlert, resultTargetKey };
};
