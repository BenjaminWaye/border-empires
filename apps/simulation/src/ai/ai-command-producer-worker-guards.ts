import type { CommandEnvelope } from "@border-empires/sim-protocol";

// TRAIN_REGIMENT and SEND_REGIMENT ride the preplan path too (ai-regiment-train-planner.ts, ai-regiment-send-planner.ts): the producer waits for it to apply and
// re-syncs the player before planning again, so a stale view (manpower, regiments in training) can't order the same thing twice.
export const isAutomationPreplanCommand = (type: CommandEnvelope["type"]): boolean =>
  type === "CHOOSE_TECH" || type === "CHOOSE_DOMAIN" || type === "TRAIN_REGIMENT" || type === "SEND_REGIMENT";
export const isExpandAction = (type: CommandEnvelope["type"]): boolean => type === "EXPAND" || type === "ATTACK";
export const isBuildAction = (type: CommandEnvelope["type"]): boolean =>
  type === "BUILD_FORT" || type === "BUILD_OBSERVATORY" || type === "BUILD_SIEGE_BATTERY" ||
  type === "BUILD_ECONOMIC_STRUCTURE" || type === "CANCEL_FORT_BUILD" || type === "CANCEL_STRUCTURE_BUILD" ||
  type === "CANCEL_SIEGE_BATTERY_BUILD";
