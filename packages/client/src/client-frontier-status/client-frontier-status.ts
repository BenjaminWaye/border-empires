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

const managedTitles = new Set<string>([
  "Recovering attack",
  "Recovering expansion",
  "Recovering frontier action",
  "Expansion sync delayed"
]);

export const showRecoveredFrontierAlert = (
  state: CaptureAlertState,
  showCaptureAlert: (title: string, detail: string, tone?: "info" | "success" | "error" | "warn") => void
): void => {
  const detail = state.actionAcceptedAck ? "The fight resumes once you are back in sync." : "Reconnected. Confirming your last action.";
  showCaptureAlert(recoveryTitleForAction(state.actionCurrent?.actionType), detail, "warn");
};

export const clearFrontierStatusAlert = (state: Pick<ClientState, "captureAlert">): void => {
  if (!state.captureAlert || !managedTitles.has(state.captureAlert.title)) return;
  state.captureAlert = undefined;
};
