import { TOWN_UPKEEP_LABEL, townUpkeepCoinPerMinute } from "@border-empires/game-domain";
import { TOWN_ADMINISTRATION_LABEL, townAdministrationCoinPerMinute } from "@border-empires/shared";

export type TownCostRow = { label: string; coinPerMinute: number; count: number };

/** What a House's garrisoned towns cost it: upkeep by size, then administration past the free towns; [] with no town. */
export const townCostRows = (tiers: Iterable<string | undefined>, grossCoinPerMinute: number): TownCostRow[] => {
  const all = [...tiers];
  return [
    { label: TOWN_UPKEEP_LABEL, coinPerMinute: townUpkeepCoinPerMinute(all, grossCoinPerMinute), count: all.length },
    { label: TOWN_ADMINISTRATION_LABEL, coinPerMinute: townAdministrationCoinPerMinute(all.length), count: all.length }
  ].filter((row) => row.coinPerMinute > 0);
};

/** The same rows as one sum, for the tick that charges them. */
export const townCostCoinPerMinute = (tiers: Iterable<string | undefined>, grossCoinPerMinute: number): number =>
  townCostRows(tiers, grossCoinPerMinute).reduce((sum, row) => sum + row.coinPerMinute, 0);
