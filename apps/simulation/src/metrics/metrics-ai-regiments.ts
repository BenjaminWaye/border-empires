// Fixed-size process counters for AI regiment training (ai/ai-regiment-train-planner.ts),
// appended to /metrics through metrics-ai-arms.ts. Monotonic; one label per outcome.
import { AI_REGIMENT_SEND_OUTCOMES, type AiRegimentSendOutcome } from "../ai/ai-regiment-send-planner.js";
import { AI_REGIMENT_TRAIN_OUTCOMES, type AiRegimentTrainOutcome } from "../ai/ai-regiment-train-planner.js";

const outcomes = new Map<AiRegimentTrainOutcome, number>();
const sendOutcomes = new Map<AiRegimentSendOutcome, number>();
let homeViewTruncated = 0;

/** One preplan's regiment decision: "trained" or the gate that stopped it. */
export const countAiRegimentTrainOutcome = (outcome: AiRegimentTrainOutcome): void => {
  outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
};

/** One preplan's send decision: "sent" or the gate that stopped it. */
export const countAiRegimentSendOutcome = (outcome: AiRegimentSendOutcome): void => {
  sendOutcomes.set(outcome, (sendOutcomes.get(outcome) ?? 0) + 1);
};

/** A planner view dropped homes past AI_REGIMENT_HOME_VIEW_MAX. */
export const countAiRegimentHomeViewTruncated = (): void => {
  homeViewTruncated += 1;
};

export const renderAiRegimentsPrometheusLines = (): string[] => [
  "# TYPE sim_ai_regiment_train_total counter",
  ...AI_REGIMENT_TRAIN_OUTCOMES.map((outcome) => `sim_ai_regiment_train_total{outcome="${outcome}"} ${outcomes.get(outcome) ?? 0}`),
  "# TYPE sim_ai_regiment_send_total counter",
  ...AI_REGIMENT_SEND_OUTCOMES.map((outcome) => `sim_ai_regiment_send_total{outcome="${outcome}"} ${sendOutcomes.get(outcome) ?? 0}`),
  "# TYPE sim_ai_regiment_home_view_truncated_total counter",
  `sim_ai_regiment_home_view_truncated_total ${homeViewTruncated}`
];

/** Test-only. */
export const resetAiRegimentsMetricsForTest = (): void => {
  outcomes.clear();
  sendOutcomes.clear();
  homeViewTruncated = 0;
};
