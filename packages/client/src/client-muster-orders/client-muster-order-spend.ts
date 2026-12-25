// The Orders sheet's spending limit: how much manpower the flag may hold for its orders
// (MusterState.spendCap). Below the flag's full size, the rest of the pool stays free for other
// flags and attacks; at full size there is no limit. The server stops the flag's refill at it and
// never grows the flag past it (apps/simulation/src/runtime-muster-tick/muster-auto-grow.ts).
import { MUSTER_ATTACK_COST } from "@border-empires/shared";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";

/**
 * The flag size the Orders sheet's Spend slider works from; undefined hides the slider. With regiments on, a
 * flag holds only the regiments called to it and never fills from the pool, so a limit on its refill means
 * nothing (owner 2026-12-25: "remove the spend slider it doesn't make sense"). Sent without one, the orders
 * also clear any limit set before.
 */
export const spendSliderFlagCap = (flagCap: number | undefined): number | undefined => (flagsFillFromRegimentsOnly() ? undefined : flagCap);

export type SpendLimitInput = { flagCap: number; spendCap: number | undefined };

const STEP = 10;

/** "Up to 300 MP", or "No limit" at the flag's full size (it may then grow to fit an order's target). */
export const spendLimitLabel = (spendCap: number, flagCap: number): string =>
  spendCap > 0 && spendCap < flagCap ? `Up to ${spendCap} MP` : "No limit";

/**
 * The slider's top: the flag's size rounded up to a whole step, so "No limit" can always be reached
 * (a 155 MP flag on 10 MP steps would otherwise stop at 150 and send that as a limit).
 */
export const spendSliderMax = (flagCap: number): number => Math.ceil(flagCap / STEP) * STEP;

export const spendLimitHtml = (input: SpendLimitInput): string => {
  const min = Math.min(MUSTER_ATTACK_COST, input.flagCap);
  const value = input.spendCap && input.spendCap < input.flagCap ? input.spendCap : spendSliderMax(input.flagCap);
  return `<div class="effort-section" data-muster-order-spend-section>
      <div class="effort-section-head"><span class="effort-section-label">Spend</span><span class="effort-confirm-readout" data-muster-order-spend-value>${spendLimitLabel(value, input.flagCap)}</span></div>
      <input type="range" class="effort-confirm-range" data-muster-order-spend aria-label="Most manpower the flag holds for its orders" min="${min}" max="${spendSliderMax(input.flagCap)}" step="${STEP}" value="${value}" />
    </div>`;
};
