import type {
  PersonalActivityBuildingCard,
  PersonalActivityDockCard,
  PersonalActivityMusterCard,
  PersonalActivityScoutReportCard,
  PersonalActivityScoutSightedCard,
  PersonalActivitySupplyEndedCard,
  PersonalActivityTerritoryCard,
  PersonalActivityTownCard,
  PersonalActivityTownUpgradedCard,
  PersonalActivityWaystationCard
} from "@border-empires/game-domain";

import type { PersonalImpactEvent } from "../personal-impact-log/personal-impact-log.js";

export type PersonalImpactCards = {
  land: PersonalActivityTerritoryCard[];
  waystations: PersonalActivityWaystationCard[];
  towns: PersonalActivityTownCard[];
  townUpgrades: PersonalActivityTownUpgradedCard[];
  docks: PersonalActivityDockCard[];
  musters: PersonalActivityMusterCard[];
  buildings: PersonalActivityBuildingCard[];
  scouting: Array<PersonalActivityScoutReportCard | PersonalActivityScoutSightedCard>;
  supplies: PersonalActivitySupplyEndedCard[];
};

export const personalImpactCardsForPlayer = (playerId: string, events: readonly PersonalImpactEvent[]): PersonalImpactCards => {
  const cards: PersonalImpactCards = { land: [], waystations: [], towns: [], townUpgrades: [], docks: [], musters: [], buildings: [], scouting: [], supplies: [] };
  const supplyIds = new Set<string>();
  for (const event of events) {
    if (event.playerId !== playerId) continue;
    if (event.kind === "LAND_CLAIMED") {
      cards.land.push({ kind: "TERRITORY_FLIP_GROUP", id: event.id, occurredAt: event.occurredAt, direction: "GAINED", counterpartyPlayerId: undefined, tileCount: event.tileCount, x: event.x, y: event.y });
    } else if (event.kind === "WAYSTATION_ACTIVATED") {
      cards.waystations.push({ ...event });
    } else if (event.kind === "TOWN_CAPTURED" || event.kind === "TOWN_LOST") {
      cards.towns.push({ ...event });
    } else if (event.kind === "TOWN_UPGRADED") {
      cards.townUpgrades.push({ ...event });
    } else if (event.kind === "DOCK_CAPTURED" || event.kind === "DOCK_LOST") {
      cards.docks.push({ ...event });
    } else if (event.kind === "MUSTER_CAPTURED" || event.kind === "MUSTER_LOST") {
      cards.musters.push({ ...event });
    } else if (event.kind === "BUILDING_COMPLETED") {
      cards.buildings.push({ ...event });
    } else if (event.kind === "SCOUT_REPORT") {
      cards.scouting.push({ ...event, empiresSighted: [...event.empiresSighted] });
    } else if (event.kind === "SCOUT_SIGHTED") {
      cards.scouting.push({ ...event });
    } else if (event.kind === "SUPPLY_ENDED" && !supplyIds.has(event.id)) {
      supplyIds.add(event.id);
      cards.supplies.push({ ...event, youGave: { ...event.youGave }, youGot: { ...event.youGot } });
    }
  }
  return cards;
};
