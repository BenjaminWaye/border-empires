import { regimentFortifyDetail, regimentSiegeDetail } from "../client-regiments/client-regiments-fort-copy.js";
import { ANCILLARY_DEPOT_BASE_CAP_SHARE, ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE, ANCILLARY_DEPOT_MANPOWER_CAP_BONUS, ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE, manpowerPerBatch, NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY, RESOURCE_NETWORKS, networkResourceForAction, VIVARIUM_BIOTA_SLOTS, INCUBATION_ENGINE_INSTANT_POPULATION_BURST, INCUBATION_ENGINE_ONGOING_GROWTH_MULT } from "@border-empires/shared";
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
  const supportedTownLabel = supportedTown?.town?.name ? supportedTown.town.name : supportedTown ? `town at (${supportedTown.x}, ${supportedTown.y})` : "supported town";
  if (actionId === "settle_land") return "Station troops here so the tile can be defended and built on, and its town or resource starts producing.";
  if (actionId === "settle_many") return "Select frontier tiles on the map, then confirm their total garrison cost.";
  if (actionId === "build_fortification") {
    // The Fortify row opens the tier picker (client-structure-tier-options.ts);
    // the copy names the standing tier when there is one, never a fixed target.
    const regimentDetail = regimentFortifyDetail(Boolean(tile.fort));
    if (regimentDetail) return regimentDetail;
    if (tile.fort) {
      return `Upgrade this ${FORT_VARIANT_LABELS[tile.fort.variant ?? "FORT"]} to a stronger tier — pick which one. Stronger tiers defend harder but cost more manpower and TITANIUM slots.`;
    }
    return `Fortify this tile — pick a tier. A Palisade (${FORT_TIER_LADDER.PALISADE.defenseMult}x) needs no tech; Forts (${FORT_TIER_LADDER.FORT.defenseMult}x and up) stop failed attacks from costing the origin tile.`;
  }
  if (actionId === "build_palisade") return "Build a lighter fortification on this border or dock tile. Weaker than a full fort, but coin-only.";
  if (actionId === "build_observatory")
    return `Extends local vision by ${OBSERVATORY_VISION_BONUS} and protects your own tiles within ${OBSERVATORY_PROTECTION_RADIUS} tiles from hostile Aether abilities (Purge, EMP, Siphon, terrain shaping, Aether Bridge landings) — it never covers unclaimed land or other players' tiles. Each Aether ability cast from this tower spends one of its 3 shots per 24h. Protection pauses while it is out of shots or unpowered; a Siphon cast during that gap ends as soon as the tower is back online.`;
  if (actionId === "build_siege_camp") {
    const regimentDetail = regimentSiegeDetail();
    if (regimentDetail) return regimentDetail;
    if (tile.siegeBattery) {
      return `Upgrade this ${SIEGE_VARIANT_LABELS[tile.siegeBattery.variant ?? "SIEGE_BATTERY"]} to a stronger tier — pick which one. Stronger tiers attack harder but take more UMBRITE slots.`;
    }
    return `${tile.economicStructure?.type === "RELAY_BEACON" ? "Turn this Relay Beacon into a siege structure" : "Adds an offensive staging point. Does not extend reach"} — pick a tier. Siege Batteries attack at ${SIEGE_TIER_LADDER.SIEGE_BATTERY.attackMult}x, up to ${SIEGE_TIER_LADDER.DREAD_TOWER.attackMult}x for a Dread Tower.`;
  }
  if (actionId === "build_relay_beacon") return "Build a Relay Beacon on this border or dock tile. First 5 Relay Beacons build instantly (50 manpower each, no FOOD slot cost); 6th onward requires 1 FOOD upkeep. Grants a smaller attack bonus than a full Siege Battery.";
  if (actionId === "build_hydrogarden") return tile.resource === "FARM" ? `Adds +${TILE_SLOT_BOOST_STRUCTURES.HYDROGARDEN} FOOD slots on grain resource tiles.` : "Hydrogardens do not boost fish output.";
  if (actionId === "build_farm_plot") return `Town folk farm a plain support tile: +${FARM_PLOT_FOOD_SLOT_SUPPLY.FARM_PLOT} FOOD slot. No tech or upkeep. Not on resource tiles.`;
  if (actionId === "build_hydrogarden_plot") return `Hyperfeed stock turns this Farm Plot into a Hydrogarden Plot: ${FARM_PLOT_FOOD_SLOT_SUPPLY.HYDROGARDEN_PLOT} FOOD slots in all, +${HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS} near Hydroworks. Keeps its FOOD while upgrading.`;
  if (actionId === "build_titanium_weapons_factory") return "Military-industrial structure. Grants +1.5% attack / +3% defense per copy, empire-wide. No per-town limit, but cost rises with each one you own.";
  if (actionId === "build_umbrite_weapons_factory") return "Military-industrial structure. Grants +3% attack / +1.5% defense per copy, empire-wide. No per-town limit, but cost rises with each one you own.";
  if (actionId === "build_manufactory") {
    // manufactory-stacking task: this describes what THIS one Manufactory will add
    // (stacks additively with any other Manufactory already supporting the
    // town), not the town's total post-build multiplier.
    const perManufactoryPercent = Math.round((manufactoryGoldProductionMultiplier(1, Boolean(supportedTown?.town?.clearingHouseActive)) - 1) * 100);
    return `Build on this support tile for ${supportedTownLabel}. Grants +${Math.round(MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN * 1_440)} coin/day, +${perManufactoryPercent}% town coin production, and +${MANUFACTORY_INSTANT_GOLD_BONUS} instant coin on completion (stacks with other Manufactories).`;
  }
  if (actionId === "build_incubation_engine") {
    // Incubation Engine (Incubation Engine) grants an instant one-time population
    // burst on completion PLUS a flat ongoing growth-rate multiplier — see
    // incubationEngineGrowthMultiplier in packages/game-domain for the current
    // formula and its history (commit 7a51b06b removed the ongoing bonus;
    // reintroduced at a lower rate 2026-08-26).
    return `Build on this support tile for ${supportedTownLabel}. Grants an instant +${INCUBATION_ENGINE_INSTANT_POPULATION_BURST.toLocaleString("en-US")} population burst on completion, plus +${Math.round((INCUBATION_ENGINE_ONGOING_GROWTH_MULT - 1) * 100)}% ongoing population growth.`;
  }
  if (actionId === "build_bank") {
    return `Build on this support tile for ${supportedTownLabel}. Grants +50% city income and +1 flat income.`;
  }
  if (actionId === "build_sky_dock") return "Build a Sky Dock on empty garrisoned land. Bombard enemy tiles within 30 tiles for crystal.";
  if (actionId === "build_ambaric_transformer") return "Late-game power node. Sky and monument structures in its radius stay online.";
  if (actionId === "build_trade_nexus") {
    return `Build on this support tile for ${supportedTownLabel}. Enables the road network itself — towns only share their connected-town income bonus with each other if at least one has a Trade Nexus built.`;
  }
  if (actionId === "build_hydroworks") {
    // Hydroworks is not support-ring-only (structure-placement-metadata.json), so
    // the copy must not say "support tile". Effect first, and placement worded so
    // it still reads right on frontier tiles (" • garrisons this tile first").
    return `Each of your Hydrogardens within ${HYDROWORKS_RADIUS} tiles gains +${HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS} FOOD slots. Can go on any empty land tile you hold — no town, support or resource tile needed.`;
  }
  if (actionId === "build_census_hall") {
    return `Build on this support tile for ${supportedTownLabel}. Grants +${CENSUS_HALL_POPULATION_BONUS_PER_CONNECTED_INCUBATION_ENGINE.toLocaleString()} population per connected Incubation Engine and cuts this town's tier-upgrade coin cost by ${Math.round((1 - CENSUS_HALL_TOWN_TIER_UPGRADE_GOLD_COST_MULT) * 100)}%.`;
  }
  if (actionId === "build_clearing_house") {
    return `Build on this support tile for ${supportedTownLabel}. Raises the coin bonus of every connected Manufactory from +${Math.round(MANUFACTORY_GOLD_PRODUCTION_BONUS * 100)}% to +${Math.round(MANUFACTORY_GOLD_PRODUCTION_BONUS_CLEARING_HOUSE * 100)}% per copy.`;
  }
  // §Cap removal: build as many of these as affordable; each occupies 1 slot and can be flipped between Refine/Sell off later.
  if (actionId === "build_umbrite_works") return "Occupies 1 Umbrite slot on this support tile. Refine (default): 30 coin/day upkeep for 18 umbrite/day. Can be flipped to Sell off later: 8 coin/day from the slot instead.";
  if (actionId === "build_titanium_works") return "Occupies 1 Titanium slot on this support tile. Refine (default): 30 coin/day upkeep for 18 titanium/day. Can be flipped to Sell off later: 8 coin/day from the slot instead.";
  if (actionId === "build_aether_condenser") return "Occupies 1 Crystal slot on this support tile. Refine (default): 40 coin/day upkeep for 12 crystal/day. Can be flipped to Sell off later: 10 coin/day from the slot instead.";
  if (actionId === "upgrade_umbrite_works" || actionId === "upgrade_titanium_works" || actionId === "upgrade_aether_condenser" || actionId === "enable_converter_structure" || actionId === "disable_converter_structure" || actionId === "set_converter_structure_mode")
    return converterStructureDetailText(actionId, tile);
  if (actionId === "enable_observatory" || actionId === "disable_observatory" || actionId === "cancel_siphon") return observatoryToggleDetailText(actionId);
  if (actionId === "abandon_territory")
    return "Give this tile up. The land goes neutral; anything built on it (fort, Aether Tower, economic structure) stays standing and is picked up by whoever claims the tile next. Siege Batteries and Relay Beacons are razed, and any mustered manpower is returned to your pool.";
  if (actionId === "build_ancillary_depot") return `Manpower depot. Adds +${ANCILLARY_DEPOT_MANPOWER_CAP_BONUS} manpower cap plus ${Math.round(ANCILLARY_DEPOT_BASE_CAP_SHARE * 100)}% of this town's terrain-adjusted base capacity, or ${Math.round(ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE * 100)}% if a Reserve Lattice is in this town's connected network.`;
  if (actionId === "build_vivarium") return `Sealed biota dome. Covers ${VIVARIUM_BIOTA_SLOTS} of this town's sedative biota ${VIVARIUM_BIOTA_SLOTS === 1 ? "slot" : "slots"}, so a City, Great City or Monumental City needs that many fewer from your biota sites. Stacks: build one per slot the town needs.`;
  if (actionId === "build_ancillary_factory") return `Raises manpower regeneration across your whole empire: +${manpowerPerBatch(ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE)} manpower per batch, plus +${manpowerPerBatch(NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY)} more if a Neural Works is in this town's connected network. Stacks: build as many as the town has room for.`;
  if (actionId === "build_reserve_lattice") return `Network amplifier. Each Ancillary Depot in this town's connected network adds ${Math.round(ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE * 100)}% of its town's terrain-adjusted base capacity to your manpower cap, instead of ${Math.round(ANCILLARY_DEPOT_BASE_CAP_SHARE * 100)}%. One per connected-town network.`;
  const networkResource = networkResourceForAction(actionId);
  if (networkResource) return `Build on this ${RESOURCE_NETWORKS[networkResource].name.toLowerCase()} deposit. ${RESOURCE_NETWORKS[networkResource].description}`;
  if (actionId === "build_harbor_exchange") return "Build on a garrisoned dock tile. Adds +5 coin / day per connected owned dock.";
  if (actionId === "build_lockworks_port") return "Upgrade a Harbor Exchange into a Lockworks Port with stronger dock-route income and storage.";
  if (actionId === "build_neural_works") return `Build on a town support tile. Mustering hub: boosts outpost muster speed within 50 tiles, and adds +${manpowerPerBatch(NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY)} manpower per batch empire-wide for every connected Ancillary Factory.`;
  if (actionId === "build_exchange_house") return "Build on a great commercial city's support tile. It scales coin and growth with the local support network.";
  if (actionId === "build_imperial_exchange_part_1") return "Build the Golden Ledger, one of the Imperial Exchange's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_imperial_exchange_part_2") return "Build the Counting Engine, one of the Imperial Exchange's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_imperial_exchange_part_3") return "Build the Sovereign Seal, one of the Imperial Exchange's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_sovereign_siege_engine_part_1") return "Build The Long Barrel, one of the Sovereign Siege Engine's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_sovereign_siege_engine_part_2") return "Build the Fracture Core, one of the Sovereign Siege Engine's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_sovereign_siege_engine_part_3") return "Build the Sky-Marking Array, one of the Sovereign Siege Engine's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_aegis_dome_part_1") return "Build the Shield Lattice, one of the Aegis Dome's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_aegis_dome_part_2") return "Build the Ward Anchor, one of the Aegis Dome's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_aegis_dome_part_3") return "Build the Aegis Crown, one of the Aegis Dome's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_astral_dock_part_1") return "Build the Launch Cradle, one of the Astral Dock's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_astral_dock_part_2") return "Build the Orbital Array, one of the Astral Dock's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_astral_dock_part_3") return "Build the Aether Sail, one of the Astral Dock's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_census_directorate_part_1") return "Build the Census Engine, one of the Census Directorate's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_census_directorate_part_2") return "Build the Registry Vault, one of the Census Directorate's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_census_directorate_part_3") return "Build the Levy Charter, one of the Census Directorate's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_titanium_levy_part_1") return "Build the Muster Klaxon, one of The Titanium Levy's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_titanium_levy_part_2") return "Build the Titanium Standard, one of The Titanium Levy's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_titanium_levy_part_3") return "Build the Levy Writ, one of The Titanium Levy's 3 unique components, in a Great City or Monumental City.";
  if (actionId === "build_imperial_exchange") return "Place the final Imperial Exchange after finishing three parts.";
  if (actionId === "build_sovereign_siege_engine") return "Place the final Sovereign Siege Engine after finishing three parts.";
  if (actionId === "build_aegis_dome") return "Place the final Aegis Dome after finishing three parts.";
  if (actionId === "build_astral_dock") return "Place the final Astral Dock after finishing three parts.";
  if (actionId === "build_census_directorate") return "Place the final Census Directorate after finishing three parts.";
  if (actionId === "build_titanium_levy") return "Place the final Titanium Levy after finishing three parts.";
  if (actionId === "imperial_exchange_levy") return "Choose one rival and seize 100% of their coin. Free, 24h cooldown.";
  if (actionId === "sovereign_siege_engine_strike") return "Charge the Sovereign Siege Engine and choose an enemy tile, even one in fog; you get a look at it as the shot lands. The shot tears a 3x3 crater: every town in it loses 5 million people and is destroyed if that empties it, and every building in it is destroyed. Your own and allied land is spared. Free; once every 24 hours.";
  if (actionId === "sky_dock_bombard") return "Arm the Sky Dock and choose an enemy land tile within 30 tiles to bombard.";
  if (actionId === "retort_recast_food") return "Recast this exposed resource tile into a food vein.";
  if (actionId === "retort_recast_titanium") return "Recast this exposed resource tile into a titanium vein.";
  if (actionId === "retort_recast_crystal") return "Recast this exposed resource tile into a crystal vein.";
  if (actionId === "retort_recast_umbrite") return "Recast this exposed resource tile into an umbrite vein.";
  if (actionId === "aether_emp") return "Fire an Aether EMP to disable that empire's nearby Ambaric Transformers, and everything they power, for 15 minutes.";
  if (actionId === "city_overclock") return "Overclock this city for 15 minutes to boost local growth, income, and manpower output.";
  if (actionId === "astral_dock_launch") return "Launch one satellite for 24 hours of full-map vision. You must wait for the current satellite to come down before launching another.";
  if (actionId === "aegis_lock") return "Seal the Aegis Dome region so hostile attacks cannot change ownership and hostile abilities fail for a short time.";
  if (actionId === "build_ministry_hall") return "Administrative center. Reduces the FOOD slot demand of any town within " + MINISTRY_HALL_RADIUS + " tiles by its tier's step (Town/City/Great City/Monumental City each need progressively more FOOD slots — a nearby Ministry Hall waives that extra demand).";
  if (actionId === "build_resonance_grid") return "Resonance grid. Blocks enemy sky bombardment within 30 tiles and reveals the attack origin.";
  if (actionId === "remove_structure") {
    const structureName = structureNameForTile(tile);
    if (!structureName) return undefined;
    if (tile.economicStructure) {
      return `Remove this ${structureName}. Its income, upkeep, and structure effects stay disabled until removal finishes.`;
    }
    if (tile.fort) return `Remove this ${structureNameForTile(tile)}. Its defense bonus is disabled until removal finishes.`;
    if (tile.observatory) return "Remove this Aether Tower. Its vision and protection effects are disabled until removal finishes.";
    if (tile.siegeBattery) return `Remove this ${structureNameForTile(tile)}. Its attack bonus is disabled until removal finishes.`;
  }
  return undefined;
};
