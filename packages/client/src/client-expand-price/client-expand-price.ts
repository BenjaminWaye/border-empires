import { expandManpowerCostForClaim } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

export type ExpandPriceState = Pick<ClientState, "expandPriceAnchors" | "expandDistanceCostMult">;

/**
 * The manpower an EXPAND onto `target` costs, exactly as the sim charges it
 * (runtime-frontier-command.ts): the same everywhere, halved by Expansion
 * Doctrine (packages/shared expand-manpower-cost.ts).
 */
export const expandManpowerCostForTarget = (
  state: ExpandPriceState,
  target: { readonly x: number; readonly y: number },
  from?: { readonly x: number; readonly y: number }
): number => expandManpowerCostForClaim(target, state.expandPriceAnchors, state.expandDistanceCostMult, from);
