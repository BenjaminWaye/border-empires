import type { ClientState } from "../client-state/client-state.js";

type CaptureAlertState = Pick<ClientState, "actionCurrent" | "actionAcceptedAck" | "captureAlert">;
type FrontierActionType = "ATTACK" | "EXPAND" | undefined;

const recoveryTitleForAction = (actionType: FrontierActionType): string => {
  switch (actionType) {
    case "ATTACK":
      return "Recovering attack";
    case "EXPAND":
      return "Recovering expansion";
    default:
      return "Recovering frontier action";
  }
};

/** The expansion timeout alert title in client-runtime-loop.ts (kept in step by client-login-frontier-regression.test.ts); listed below so a late reply clears it. */
export const EXPANSION_DELAYED_TITLE = "Expansion delayed";

const managedTitles = new Set<string>([
  "Recovering attack",
  "Recovering expansion",
  "Recovering frontier action",
  EXPANSION_DELAYED_TITLE
]);

export const showRecoveredFrontierAlert = (
  state: CaptureAlertState,
  showCaptureAlert: (title: string, detail: string, tone?: "info" | "success" | "error" | "warn") => void
): void => {
  const detail = state.actionAcceptedAck ? "Accepted. It carries on once you reconnect." : "Reconnected. Confirming your last action.";
  showCaptureAlert(recoveryTitleForAction(state.actionCurrent?.actionType), detail, "warn");
};

export const clearFrontierStatusAlert = (state: Pick<ClientState, "captureAlert">): void => {
  if (!state.captureAlert || !managedTitles.has(state.captureAlert.title)) return;
  state.captureAlert = undefined;
};
