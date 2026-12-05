import { expandManpowerCostForClaim } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

export type ExpandPriceState = Pick<ClientState, "expandPriceAnchors" | "expandDistanceCostMult">;

/**
 * The manpower an EXPAND onto `target` costs, exactly as the sim charges it
 * (runtime-frontier-command.ts): the base price within 3 tiles of the
 * nearest settled town, AFC or dock, +5 a tile beyond. A claim from an
 * origin not adjacent to the target is a dock or aether-bridge crossing,
 * priced from where it lands, so it costs the base price.
 */
export const expandManpowerCostForTarget = (
  state: ExpandPriceState,
  target: { readonly x: number; readonly y: number },
  from?: { readonly x: number; readonly y: number }
): number => expandManpowerCostForClaim(target, state.expandPriceAnchors, state.expandDistanceCostMult, from);
