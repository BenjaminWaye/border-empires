// AI regiments on the attack (owner 2026-12-27: AI Houses send regiments to their flags, "otherwise they can't
// attack"; docs/standing-regiments-plan.md).
//
// An AI flag that is saving up for its target gets a regiment from the nearest home that can spare one. Rules:
//  - a home always keeps at least one regiment back, so its land stays defended;
//  - only regiments at full strength go; worn ones refill at home first;
//  - only to a flag short of what a battle against regiments takes (it pays for militia-only land from the pool, and
//    the playtest of 2026-12-27 saw a regiment wasted on one of those), one regiment on the way to it at a time, so a flag never
//    pulls more than its fight takes.
// Runs in the planner worker's preplan step (ai-preplan-command.ts) and emits a normal
// SEND_REGIMENT {regimentId, x, y}; the sim validates it as it does a human's.
// Cost: the view's homes (AI_REGIMENT_HOME_VIEW_MAX) x its flags (MUSTER_MAX_TILES).
import { wrappedChebyshevDistance } from "@border-empires/shared";
import type { PlannerRegimentDefence } from "./ai-regiment-defence-view.js";

export const AI_REGIMENT_SEND_OUTCOMES = ["sent", "disabled", "cooldown", "no_flag", "no_spare"] as const;
export type AiRegimentSendOutcome = (typeof AI_REGIMENT_SEND_OUTCOMES)[number];

/** Regiments a home keeps to defend it. */
export const AI_REGIMENT_HOME_GUARD = 1;

export type AiRegimentSendChoice = { outcome: AiRegimentSendOutcome; target?: { regimentId: string; x: number; y: number } };

export const chooseAiRegimentSend = (defence: PlannerRegimentDefence | undefined, coolingDown: boolean): AiRegimentSendChoice => {
  if (!defence) return { outcome: "disabled" };
  if (coolingDown) return { outcome: "cooldown" };
  if (defence.flagsWaiting.length === 0) return { outcome: "no_flag" };
  let best: { regimentId: string; x: number; y: number; distance: number } | undefined;
  for (const home of defence.homes) {
    const regimentId = home.ready[0];
    if (regimentId === undefined || home.waiting <= AI_REGIMENT_HOME_GUARD) continue;
    for (const flag of defence.flagsWaiting) {
      const distance = wrappedChebyshevDistance(home.x, home.y, flag.x, flag.y);
      if (!best || distance < best.distance) best = { regimentId, x: flag.x, y: flag.y, distance };
    }
  }
  if (!best) return { outcome: "no_spare" };
  return { outcome: "sent", target: { regimentId: best.regimentId, x: best.x, y: best.y } };
};
