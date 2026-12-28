// Extracted from client-types.ts (500-line source budget, see AGENTS.md) to
// make room for new tile fields without growing that file further.

export type TileActionDef = {
  id:
    | import("@border-empires/shared").NetworkBuildAction
    | import("./client-refineries/refinery-action-ids.js").RefineryBuildActionId
    | import("./client-refineries/refinery-action-ids.js").RefineryPickerActionId
    | "settle_land"
    | "settle_many"
    | "garrison_town_plots"
    | "launch_attack"
    | "attack_connected_region"
    | "reveal_empire"
    | "reveal_empire_stats"
    | "survey_sweep"
    | "build_fortification"
    | "build_palisade"
    | "build_observatory"
    | "build_hydrogarden"
    | "build_hydroworks"
    | "build_farm_plot"
    | "build_hydrogarden_plot"
    | "build_manufactory"
    | "build_incubation_engine"
    | "build_census_hall"
    | "build_bank"
    | "build_clearing_house"
    | "build_sky_dock"
    | "build_ambaric_transformer"
    | "build_umbrite_works"
    | "upgrade_umbrite_works"
    | "build_titanium_works"
    | "upgrade_titanium_works"
    | "build_aether_condenser"
    | "upgrade_aether_condenser"
    | "build_fuel_plant"
    | "build_trade_nexus"
    | "build_ancillary_depot"
    | "train_regiment"
    | "build_vivarium"
    | "build_harbor_exchange"
    | "build_lockworks_port"
    | "build_neural_works"
    | "build_exchange_house"
    | "build_imperial_exchange_part_1"
    | "build_imperial_exchange_part_2"
    | "build_imperial_exchange_part_3"
    | "build_sovereign_siege_engine_part_1"
    | "build_sovereign_siege_engine_part_2"
    | "build_sovereign_siege_engine_part_3"
    | "build_aegis_dome_part_1"
    | "build_aegis_dome_part_2"
    | "build_aegis_dome_part_3"
    | "build_astral_dock_part_1"
    | "build_astral_dock_part_2"
    | "build_astral_dock_part_3"
    | "build_census_directorate_part_1"
    | "build_census_directorate_part_2"
    | "build_census_directorate_part_3"
    | "build_titanium_levy_part_1"
    | "build_titanium_levy_part_2"
    | "build_titanium_levy_part_3"
    | "build_imperial_exchange"
    | "build_sovereign_siege_engine"
    | "build_aegis_dome"
    | "build_astral_dock"
    | "build_census_directorate"
    | "build_titanium_levy"
    | "build_ministry_hall"
    | "build_resonance_grid"
    | "build_ancillary_factory"
    | "build_reserve_lattice"
    | "build_weapons_workshop"
    | "build_titanium_weapons_factory"
    | "build_umbrite_weapons_factory"
    | "build_afc"
    | "call_down_afc"
    | "grow_settlement_to_town"
    | "grow_town_to_city"
    | "grow_city_to_great_city"
    | "grow_great_city_to_monumental_city"
    | "remove_structure"
    | "abandon_territory"
    | "build_siege_camp"
    | "build_relay_beacon"
    | "build_relay_beacon_frontier"
    | "relay_beacon_toward"
    | "enable_converter_structure"
    | "disable_converter_structure" | "set_converter_structure_mode" | "enable_observatory" | "disable_observatory" | "cancel_siphon"
    | "muster_hold" | "muster_advance" | "muster_march" | "muster_march_cancel" | "muster_march_cancel_2" | "muster_march_cancel_3"
    | "muster_clear" | "muster_expand_cap" | "muster_call_regiment" | "muster_call_all_regiments" | "muster_train_regiment" | "muster_send_regiment_home" | "muster_cancel_queued_attack" | "muster_orders"
    | "diplomacy"
    | "break_truce"
    | "aether_lance"
    | "suppress_aether_tower"
    | "hijack_aether_tower"
    | "forced_ancillarification"
    | "ship_salvage_to_court"
    | "activate_waystation"
    | "retort_recast_food"
    | "retort_recast_titanium"
    | "retort_recast_crystal"
    | "retort_recast_umbrite"
    | "aether_wall"
    | "aether_bridge"
    | "imperial_exchange_levy"
    | "siphon_tile"
    | "aether_emp"
    | "sovereign_siege_engine_strike"
    | "sky_dock_bombard"
    | "aegis_lock"
    | "city_overclock"
    | "astral_dock_launch"
    | "purge_siphon"
    | "create_mountain"
    | "remove_mountain"
    | "cancel_waypoint" | "approve_waypoint_attack" | "approve_waypoint_route"
    | "cancel_all_waypoints" | "clear_waypoint_and_expand_here"
    | "expand_here"
    | "march_attack_flag" | "march_attack_flag_2" | "march_attack_flag_3" | "march_attack_new_flag"
    | "march_to_pick_origin"
    | "explore_scout" | "afc_scout_drone" | "recall_scout" | "dock_cross_sea"
    | `redeploy_afc_module:${string}`;
  label: string;
  cost?: string;
  detail?: string | undefined;
  loading?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  /** A consequence of pressing it the player should see first, shown whether or not it is enabled (e.g. a town upgrade that will leave it Unruly). */
  warning?: string;
  /** A tech-locked row: the tech to open in the Manifest when the player taps "View Manifest". */
  techLinkId?: string;
  targetKey?: string;
  originKey?: string;
  /** An attack on a House you have a truce with: pressing it asks to break the truce first (client-pact-attack-gate.ts). */
  breaksTruce?: true;
  /** Attack Connected Region on a tile whose Launch Attack sheet offers "All N connected": the HUD v2 bar leaves the row out. */
  inAttackSheet?: true;
  /** Your own muster flag's controls: the HUD v2 bar gathers these behind one Flag button. */
  flagMenu?: true;
  /** Floats to the top of the list and is highlighted (Settle Land on a tile that has something to gain). */
  recommended?: boolean;
  /** Settle Land on a frontier tile: the "auto-settle these from now on" checkbox rendered under the button. */
  autoSettleOption?: import("./client-auto-settle-prompt/client-auto-settle-tile-option.js").AutoSettleOption | undefined;
  /** Fortify / Siege rows: the tiers the picker sheet offers (client-structure-tier-options.ts). */
  tierOptions?: StructureTierOption[];
};

/** One tier in the Fortify / Siege picker sheet. */
export type StructureTierOption = {
  /** What BUILD_STRUCTURE sends: a Palisade is its own structure; fort and siege tiers ride `tier`. */
  structureType: "PALISADE" | "FORT" | "SIEGE_BATTERY";
  tier?: import("@border-empires/shared").ChosenStructureTier;
  variant: import("@border-empires/shared").FortVariant | import("@border-empires/shared").SiegeBatteryVariant;
  label: string;
  /** "Defense ×2.50" / "Attack ×1.60 · Range 5". */
  stat: string;
  cost: string;
  disabled: boolean;
  disabledReason?: string;
  /** A tech-locked tier: the tech the sheet links to. */
  techLinkId?: string;
};
