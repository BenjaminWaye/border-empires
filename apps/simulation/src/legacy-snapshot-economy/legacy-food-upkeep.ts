import { MANUFACTORY_FOOD_UPKEEP, TRADE_NEXUS_FOOD_UPKEEP } from "@border-empires/game-domain";

// §upkeep-rebalance: Relay Beacon/Palisade and the Fort/Siege ladders all carry a flat 1 FOOD (0.1/min) upkeep.
const MILITARY_FOOD_UPKEEP_TYPES = new Set(["PALISADE", "RELAY_BEACON", "FORT", "TITANIUM_BASTION", "THUNDER_BASTION", "SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"]);

export const foodUpkeepPerMinuteForStructure = (structureType: string): number => {
  if (structureType === "MANUFACTORY") return MANUFACTORY_FOOD_UPKEEP / 10;
  if (structureType === "TRADE_NEXUS") return TRADE_NEXUS_FOOD_UPKEEP / 10;
  if (MILITARY_FOOD_UPKEEP_TYPES.has(structureType)) return 0.1;
  return 0;
};
