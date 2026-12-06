import type { RuntimeStructureCommandContext } from "../runtime-structure-command-handlers.js";
import { handleBuildStructureCommand } from "../runtime-structure-command-handlers.js";
import { planAiAfcReplacement } from "../ai/ai-afc-recovery.js";
import { aiHasAfcCallDownCharge, planAiAfcCallDown } from "../ai/ai-afc-call-down.js";
import { handleCallDownAfcCommand, type AfcCallDownContext } from "../afc-call-down/afc-call-down-command.js";
import { tickAfcDeliveries } from "./afc-recovery.js";

/** A single throttle per runtime; delivery state lives on players, not in timers. */
export function createAfcRecoveryTicker(contextFor: () => RuntimeStructureCommandContext, callDownContextFor: () => AfcCallDownContext): (nowMs: number) => void {
  let nextPlanAt = 0;
  return nowMs => {
    const context = contextFor();
    tickAfcDeliveries(context, nowMs);
    if (nowMs < nextPlanAt) return;
    nextPlanAt = nowMs + 15_000;
    let callDownContext: AfcCallDownContext | undefined;
    for (const player of context.players.values()) {
      // A free AFC first: an AI that lands one this pass doesn't pay for a replacement below.
      if (player.isAi && aiHasAfcCallDownCharge(player)) {
        callDownContext ??= callDownContextFor();
        const callDown = planAiAfcCallDown(callDownContext, player);
        if (callDown) handleCallDownAfcCommand(callDownContext, callDown);
      } else if (player.isAi) {
        // The charge is spent or gone: drop any half-finished site scan.
        const summary = context.summaryForPlayer?.(player.id);
        if (summary?.afcCallDownSiteScan) delete summary.afcCallDownSiteScan;
      }
      const command = planAiAfcReplacement(context, player);
      if (command) handleBuildStructureCommand(context, command);
    }
  };
}
