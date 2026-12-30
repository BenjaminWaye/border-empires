// The FOOD slots a town takes once it is garrisoned, and how many of them the player lacks: one count for the Garrison
// button, its details and the capture card. The button said "50–450 manpower" and nothing of food, the shortage stood
// only in its tooltip, which a phone never shows (six-player playtest 2026-12-31, pt-grandparent).
import { townFoodSlotDemandForTier, type PopulationTier } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

type DiscountState = Partial<Pick<ClientState, "tiles" | "me" | "domainIds" | "domainCatalog">>;
export type TownGarrisonFoodState = Pick<ClientState, "resourceSlots"> & DiscountState;

/**
 * FOOD slots Founding Concession takes off the next town garrisoned: only the first three get it
 * (maintainAfcCoreTownForTileChange). The card said 4 where the town took 2 (fast playtest run 13, pt-techtree).
 */
const coreTownDiscount = (state: DiscountState): number => {
  const discount = Math.max(0, ...(state.domainCatalog ?? []).filter((domain) => state.domainIds?.includes(domain.id)).map((domain) => Number(domain.effects?.firstThreeTownsFoodSlotReduction ?? 0)));
  if (discount === 0 || !state.tiles) return 0;
  const towns = [...state.tiles.values()].filter((tile) => tile.town && tile.ownerId === state.me && tile.ownershipState === "SETTLED" && tile.town.populationTier !== "SETTLEMENT");
  return towns.length < 3 ? discount : 0;
};

/** What garrisoning a town of `tier` asks of the food slots; undefined when it eats nothing. `short` is 0 when they are free. */
export const townGarrisonFood = (state: TownGarrisonFoodState, tier: PopulationTier | undefined): { demand: number; short: number } | undefined => {
  const demand = Math.max(0, townFoodSlotDemandForTier(tier) - coreTownDiscount(state));
  if (demand === 0) return undefined;
  const { demand: used, supply } = state.resourceSlots;
  return { demand, short: Math.max(0, used.FOOD + demand - supply.FOOD) };
};
