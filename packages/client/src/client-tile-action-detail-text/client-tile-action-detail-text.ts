import { regimentFortifyDetail, regimentSiegeDetail } from "../client-regiments/client-regiments-fort-copy.js";
import { BIOTA_SLOTS_PER_SITE, ANCILLARY_DEPOT_BASE_CAP_SHARE, ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE, ANCILLARY_DEPOT_MANPOWER_CAP_BONUS, ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE, manpowerPerBatch, NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY, RESOURCE_NETWORKS, networkResourceForAction, VIVARIUM_BIOTA_SLOTS, INCUBATION_ENGINE_INSTANT_POPULATION_BURST, INCUBATION_ENGINE_ONGOING_GROWTH_MULT } from "@border-empires/shared";
// Extracted from client-tile-menu-view.ts (file-line-cap task) — the giant
// action-id -> detail-copy if-chain has no state/dependency overlap with the
// rest of that file's tile-menu-view building, so it lives on its own here.
// Re-exported from client-tile-menu-view.ts so existing importers of
// buildDetailTextForAction don't need to change their import path.
import {
  CENSUS_HALL_POPULATION_BONUS_PER_CONNECTED_INCUBATION_ENGINE,
  CENSUS_HALL_TOWN_TIER_UPGRADE_GOLD_COST_MULT,
  FORT_TIER_LADDER,
  OBSERVATORY_PROTECTION_RADIUS,
  OBSERVATORY_VISION_BONUS,
  SIEGE_TIER_LADDER,
  FORT_VARIANT_LABELS,
  SIEGE_VARIANT_LABELS,
  TILE_SLOT_BOOST_STRUCTURES,
  FARM_PLOT_FOOD_SLOT_SUPPLY,
  TRADE_NEXUS_SHORE_COIN_PER_DAY,
  HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS
} from "@border-empires/shared";
import { manufactoryGoldProductionMultiplier, MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN, MANUFACTORY_INSTANT_GOLD_BONUS, MINISTRY_HALL_RADIUS, MANUFACTORY_GOLD_PRODUCTION_BONUS, MANUFACTORY_GOLD_PRODUCTION_BONUS_CLEARING_HOUSE } from "@border-empires/game-domain";
import { converterStructureDetailText } from "../client-converter-menu.js";
import { observatoryToggleDetailText } from "../client-observatory-toggle/client-observatory-toggle.js";
import { economicStructureName } from "../client-map-display.js";
import { HYDROWORKS_RADIUS } from "../client-structure-effects/client-structure-effects.js";
import type { Tile } from "../client-types.js";

const structureNameForTile = (tile: Tile): string | undefined => {
  if (tile.fort) return tile.fort.variant === "THUNDER_BASTION" ? "Thunder Bastion" : tile.fort.variant === "TITANIUM_BASTION" ? "Titanium Bastion" : "Fort";
  if (tile.observatory) return "Aether Tower";
  if (tile.siegeBattery) return tile.siegeBattery.variant === "DREAD_TOWER" ? "Dread Tower" : tile.siegeBattery.variant === "SIEGE_TOWER" ? "Siege Tower" : "Siege Battery";
  if (tile.economicStructure) return economicStructureName(tile.economicStructure.type);
  return undefined;
};

export const buildDetailTextForAction = (actionId: string, tile: Tile, supportedTown?: Tile): string | undefined => {
  if (actionId === "settle_land") return "Defends the tile. Its town or resource starts producing.";
  if (actionId === "settle_many") return "Pick frontier tiles on the map.";
  if (actionId === "build_fortification") {
    // The Fortify row opens the tier picker (client-structure-tier-options.ts);
    // the copy names the standing tier when there is one, never a fixed target.
    const regimentDetail = regimentFortifyDetail(Boolean(tile.fort));
    if (regimentDetail) return regimentDetail;
    if (tile.fort) {
      return `Upgrade this ${FORT_VARIANT_LABELS[tile.fort.variant ?? "FORT"]}.`;
    }
    return `Palisade ${FORT_TIER_LADDER.PALISADE.defenseMult}x, Fort ${FORT_TIER_LADDER.FORT.defenseMult}x and up.`;
  }
  if (actionId === "build_palisade") return "Weaker than a fort, coin only.";
  if (actionId === "build_observatory")
    return `Casts Aether abilities, blocks hostile ones within ${OBSERVATORY_PROTECTION_RADIUS} tiles. +${OBSERVATORY_VISION_BONUS} vision.`;
  if (actionId === "build_siege_camp") {
    const regimentDetail = regimentSiegeDetail();
    if (regimentDetail) return regimentDetail;
    if (tile.siegeBattery) {
      return `Upgrade this ${SIEGE_VARIANT_LABELS[tile.siegeBattery.variant ?? "SIEGE_BATTERY"]}.`;
    }
    return `${tile.economicStructure?.type === "RELAY_BEACON" ? "Replaces this Relay Beacon. " : ""}Attack ${SIEGE_TIER_LADDER.SIEGE_BATTERY.attackMult}x, up to ${SIEGE_TIER_LADDER.DREAD_TOWER.attackMult}x.`;
  }
  if (actionId === "build_relay_beacon") return "Extends your reach.";
  if (actionId === "build_hydrogarden") return tile.resource === "FISH" ? "No effect on fish." : `+${TILE_SLOT_BOOST_STRUCTURES.HYDROGARDEN} FOOD slots.`;
  if (actionId === "build_farm_plot") return `+${FARM_PLOT_FOOD_SLOT_SUPPLY.FARM_PLOT} FOOD slot. More on grass, side by side.`;
  if (actionId === "build_hydrogarden_plot") return `${FARM_PLOT_FOOD_SLOT_SUPPLY.HYDROGARDEN_PLOT} FOOD slots in all, +${HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS} near Hydroworks.`;
  if (actionId === "build_titanium_weapons_factory") return "+1.5% attack, +3% defense, empire-wide.";
  if (actionId === "build_umbrite_weapons_factory") return "+3% attack, +1.5% defense, empire-wide.";
  if (actionId === "build_manufactory") {
    // manufactory-stacking task: this describes what THIS one Manufactory will add
    // (stacks additively with any other Manufactory already supporting the
    // town), not the town's total post-build multiplier.
    const perManufactoryPercent = Math.round((manufactoryGoldProductionMultiplier(1, Boolean(supportedTown?.town?.clearingHouseActive)) - 1) * 100);
    return `+${Math.round(MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN * 1_440)} coin/day, +${perManufactoryPercent}% base town coin, +${MANUFACTORY_INSTANT_GOLD_BONUS} coin at once. More on hills, desert or ore, side by side.`;
  }
  if (actionId === "build_incubation_engine") {
    // Incubation Engine (Incubation Engine) grants an instant one-time population
    // burst on completion PLUS a flat ongoing growth-rate multiplier — see
    // incubationEngineGrowthMultiplier in packages/game-domain for the current
    // formula and its history (commit 7a51b06b removed the ongoing bonus;
    // reintroduced at a lower rate 2026-08-26).
    return `+${INCUBATION_ENGINE_INSTANT_POPULATION_BURST.toLocaleString("en-US")} people at once, +${Math.round((INCUBATION_ENGINE_ONGOING_GROWTH_MULT - 1) * 100)}% growth.`;
  }
  if (actionId === "build_bank") {
    return `+50% city income, +1 flat.`;
  }
  if (actionId === "build_sky_dock") return "Bombards enemy tiles within 30 tiles.";
  if (actionId === "build_ambaric_transformer") return "Powers sky and monument structures nearby.";
  if (actionId === "build_trade_nexus") {
    return `Linked towns boost each other's coin. +${TRADE_NEXUS_SHORE_COIN_PER_DAY} coin/day by water, more by Manufactories.`;
  }
  if (actionId === "build_hydroworks") {
    // Hydroworks is not support-ring-only (structure-placement-metadata.json), so
    // the copy must not say "support tile". Effect first, and placement worded so
    // it still reads right on frontier tiles (" • garrisons this tile first").
    return `+${HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS} FOOD slots per Hydrogarden within ${HYDROWORKS_RADIUS} tiles.`;
  }
  if (actionId === "build_census_hall") {
    return `+${CENSUS_HALL_POPULATION_BONUS_PER_CONNECTED_INCUBATION_ENGINE.toLocaleString()} people per linked Incubation Engine. Town upgrades −${Math.round((1 - CENSUS_HALL_TOWN_TIER_UPGRADE_GOLD_COST_MULT) * 100)}% coin.`;
  }
  if (actionId === "build_clearing_house") {
    return `Linked Manufactories: +${Math.round(MANUFACTORY_GOLD_PRODUCTION_BONUS * 100)}% → +${Math.round(MANUFACTORY_GOLD_PRODUCTION_BONUS_CLEARING_HOUSE * 100)}% coin each.`;
  }
  // §Cap removal: build as many of these as affordable; each supplies 1 slot and can be flipped between Refine/Sell off later.
  if (actionId === "build_umbrite_works") return "+1 Umbrite slot for 30 coin/day.";
  if (actionId === "build_titanium_works") return "+1 Titanium slot for 30 coin/day.";
  if (actionId === "build_aether_condenser") return "+1 Crystal slot for 40 coin/day.";
  if (actionId === "upgrade_umbrite_works" || actionId === "upgrade_titanium_works" || actionId === "upgrade_aether_condenser" || actionId === "enable_converter_structure" || actionId === "disable_converter_structure" || actionId === "set_converter_structure_mode")
    return converterStructureDetailText(actionId, tile);
  if (actionId === "enable_observatory" || actionId === "disable_observatory" || actionId === "cancel_siphon") return observatoryToggleDetailText(actionId);
  if (actionId === "abandon_territory")
    return "The tile goes neutral. Buildings stay for whoever claims it; Siege Batteries and Relay Beacons are lost.";
  if (actionId === "build_ancillary_depot") return `+${ANCILLARY_DEPOT_MANPOWER_CAP_BONUS} manpower cap, plus ${Math.round(ANCILLARY_DEPOT_BASE_CAP_SHARE * 100)}% of the town's base (${Math.round(ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE * 100)}% with a linked Reserve Lattice).`;
  if (actionId === "build_vivarium") return `Covers ${VIVARIUM_BIOTA_SLOTS} biota ${VIVARIUM_BIOTA_SLOTS === 1 ? "slot" : "slots"} for this town.`;
  if (actionId === "build_ancillary_factory") return `+${manpowerPerBatch(ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE)} manpower per batch, +${manpowerPerBatch(NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY)} more with a linked Neural Works.`;
  if (actionId === "build_reserve_lattice") return `Linked Ancillary Depots give ${Math.round(ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE * 100)}% of their town's base instead of ${Math.round(ANCILLARY_DEPOT_BASE_CAP_SHARE * 100)}%. One per linked town network.`;
  const networkResource = networkResourceForAction(actionId);
  if (networkResource === "LUXURY_BIOTA") return `+${BIOTA_SLOTS_PER_SITE} biota slots.`;
  if (networkResource) return RESOURCE_NETWORKS[networkResource].effect;
  if (actionId === "build_harbor_exchange") return "+5 coin/day per linked dock.";
  if (actionId === "build_lockworks_port") return "More dock coin and storage.";
  if (actionId === "build_neural_works") return `+${manpowerPerBatch(NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY)} manpower per batch per linked Ancillary Factory. Faster mustering within 50 tiles. One per linked town network.`;
  if (actionId === "build_exchange_house") return "More coin and growth from the town's support plots.";
  if (actionId === "build_imperial_exchange_part_1") return "1 of 3 parts · Imperial Exchange";
  if (actionId === "build_imperial_exchange_part_2") return "1 of 3 parts · Imperial Exchange";
  if (actionId === "build_imperial_exchange_part_3") return "1 of 3 parts · Imperial Exchange";
  if (actionId === "build_sovereign_siege_engine_part_1") return "1 of 3 parts · Sovereign Siege Engine";
  if (actionId === "build_sovereign_siege_engine_part_2") return "1 of 3 parts · Sovereign Siege Engine";
  if (actionId === "build_sovereign_siege_engine_part_3") return "1 of 3 parts · Sovereign Siege Engine";
  if (actionId === "build_aegis_dome_part_1") return "1 of 3 parts · Aegis Dome";
  if (actionId === "build_aegis_dome_part_2") return "1 of 3 parts · Aegis Dome";
  if (actionId === "build_aegis_dome_part_3") return "1 of 3 parts · Aegis Dome";
  if (actionId === "build_astral_dock_part_1") return "1 of 3 parts · Astral Dock";
  if (actionId === "build_astral_dock_part_2") return "1 of 3 parts · Astral Dock";
  if (actionId === "build_astral_dock_part_3") return "1 of 3 parts · Astral Dock";
  if (actionId === "build_census_directorate_part_1") return "1 of 3 parts · Census Directorate";
  if (actionId === "build_census_directorate_part_2") return "1 of 3 parts · Census Directorate";
  if (actionId === "build_census_directorate_part_3") return "1 of 3 parts · Census Directorate";
  if (actionId === "build_titanium_levy_part_1") return "1 of 3 parts · Titanium Levy";
  if (actionId === "build_titanium_levy_part_2") return "1 of 3 parts · Titanium Levy";
  if (actionId === "build_titanium_levy_part_3") return "1 of 3 parts · Titanium Levy";
  if (actionId === "build_imperial_exchange") return "Needs all 3 parts.";
  if (actionId === "build_sovereign_siege_engine") return "Needs all 3 parts.";
  if (actionId === "build_aegis_dome") return "Needs all 3 parts.";
  if (actionId === "build_astral_dock") return "Needs all 3 parts.";
  if (actionId === "build_census_directorate") return "Needs all 3 parts.";
  if (actionId === "build_titanium_levy") return "Needs all 3 parts.";
  if (actionId === "imperial_exchange_levy") return "Take 100% of one rival's coin.";
  if (actionId === "sovereign_siege_engine_strike") return "3x3 crater: every building destroyed, every town loses 5 million people (destroyed if emptied). Yours and allied land is spared.";
  if (actionId === "sky_dock_bombard") return "Bombard enemy land within 30 tiles.";
  if (actionId === "retort_recast_food") return "Turns this deposit into food.";
  if (actionId === "retort_recast_titanium") return "Turns this deposit into titanium.";
  if (actionId === "retort_recast_crystal") return "Turns this deposit into crystal.";
  if (actionId === "retort_recast_umbrite") return "Turns this deposit into umbrite.";
  if (actionId === "aether_emp") return "Knocks out nearby Ambaric Transformers and what they power for 15 minutes.";
  if (actionId === "city_overclock") return "More growth, coin and manpower for 15 minutes.";
  if (actionId === "astral_dock_launch") return "See the whole map for 24 hours.";
  if (actionId === "aegis_lock") return "Nothing in the dome can be taken for a short time.";
  if (actionId === "build_ministry_hall") return `Towns within ${MINISTRY_HALL_RADIUS} tiles need less FOOD.`;
  if (actionId === "build_resonance_grid") return "Blocks bombardment within 30 tiles.";
  if (actionId === "remove_structure") {
    const structureName = structureNameForTile(tile);
    if (!structureName) return undefined;
    if (tile.economicStructure) {
      return `Remove this ${structureName}.`;
    }
    if (tile.fort) return `Remove this ${structureNameForTile(tile)}.`;
    if (tile.observatory) return "Remove this Aether Tower.";
    if (tile.siegeBattery) return `Remove this ${structureNameForTile(tile)}.`;
  }
  return undefined;
};
