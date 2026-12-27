// Extracted from ai-planner-worker-core.ts (at the 500-line cap): when the
// preplan step returns no command, its diagnostic fields ride on the main
// planner's diagnostic so metrics still see them.
import type { AutomationPlannerDiagnostic } from "./automation-command-planner.js";

export const mergePreplanDiagnostic = (
  diagnostic: AutomationPlannerDiagnostic,
  preplan: AutomationPlannerDiagnostic | undefined
): AutomationPlannerDiagnostic => {
  if (!preplan) return diagnostic;
  return {
    ...diagnostic,
    ...(preplan.preplanReason ? { preplanReason: preplan.preplanReason } : {}),
    ...(typeof preplan.preplanNeedsEconomy === "boolean" ? { preplanNeedsEconomy: preplan.preplanNeedsEconomy } : {}),
    ...(typeof preplan.preplanNeedsFood === "boolean" ? { preplanNeedsFood: preplan.preplanNeedsFood } : {}),
    ...(typeof preplan.preplanTechChoiceAffordable === "boolean" ? { preplanTechChoiceAffordable: preplan.preplanTechChoiceAffordable } : {}),
    ...(typeof preplan.preplanDomainChoiceAffordable === "boolean" ? { preplanDomainChoiceAffordable: preplan.preplanDomainChoiceAffordable } : {}),
    ...(preplan.preplanProgressState ? { preplanProgressState: preplan.preplanProgressState } : {}),
    ...(preplan.regimentTrain ? { regimentTrain: preplan.regimentTrain } : {}),
    ...(preplan.regimentSend ? { regimentSend: preplan.regimentSend } : {})
  };
};
