import { MUSTER_ATTACK_COST, commitOddsMultiplier } from "@border-empires/shared";
import { MUSTER_COMMIT_PRESET_MULTIPLIERS, musterCommitPresetAmount, type MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";

// The info line the Orders sheet (client-muster-orders/) shows under its effort presets for an order that
// attacks. An ADVANCE flag picks its own targets, each with its own floor, so the choice is sent as a
// commitment against the generic MUSTER_ATTACK_COST floor -- the simulation keeps that ratio for every
// target it attacks (advanceFlagCommitForTarget).

/** The info line under the presets: what the chosen effort does to each auto-attack. */
export const describeAdvanceEffort = (preset: MusterCommitPreset | undefined): string => {
  const key = preset ?? "normal";
  const amount = musterCommitPresetAmount(key, MUSTER_ATTACK_COST);
  if (key === "normal") return `Each auto-attack commits just its target's floor (${amount} manpower on an unfortified tile).`;
  const odds = commitOddsMultiplier(amount, MUSTER_ATTACK_COST);
  return `Each auto-attack commits ${MUSTER_COMMIT_PRESET_MULTIPLIERS[key]}× its target's floor (${amount} manpower on an unfortified tile) · ×${odds} odds against defended tiles. The flag saves up the full amount, growing to hold it, before attacking.`;
};
