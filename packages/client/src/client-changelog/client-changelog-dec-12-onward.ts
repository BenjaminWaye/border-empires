import type { ClientChangelogEntry } from "./client-changelog-data.js";
import { REVEAL_EMPIRE_LAND_ENTRY } from "./client-changelog-reveal-empire-land.js";
import { MANIFEST_COMMISSION_INSTANT_ENTRY } from "./client-changelog-manifest-commission-instant.js";
import { BUILDING_INVESTMENT_ENTRY } from "./client-changelog-building-investment.js";
import { TOWN_PLOT_SLIDER_ENTRY } from "./client-changelog-town-plot-slider.js";
import { TOWN_PLOT_FILL_ENTRY } from "./client-changelog-town-plot-fill.js";
import { LOSS_RETURN_ENTRY } from "./client-changelog-loss-return.js";
import { MARCH_RESULTS_ENTRY } from "./client-changelog-march-results.js";
import { TOWN_UPGRADE_FEEDBACK_ENTRY } from "./client-changelog-town-upgrade-feedback.js";
import { PLOT_DEAD_ENDS_ENTRY } from "./client-changelog-plot-dead-ends.js";
import { TAP_CLEARS_STALE_REACH_ENTRY } from "./client-changelog-tap-clears-stale-reach.js";
import { WORLDBREAKER_CRATER_ENTRY } from "./client-changelog-worldbreaker-crater.js";
import { WORLDBREAKER_FOG_REVEAL_ENTRY } from "./client-changelog-worldbreaker-fog-reveal.js";
import { WORLDBREAKER_BROADCAST_FIX_ENTRY } from "./client-changelog-worldbreaker-broadcast-fix.js";
import { WORLDBREAKER_TARGETING_ENTRY } from "./client-changelog-worldbreaker-targeting.js";
import { SIEGE_INSTALLATIONS_ENTRY } from "./client-changelog-siege-installations.js";
import { SIEGE_DETAIL_REVIEW_ENTRY } from "./client-changelog-siege-detail-review.js";
import { OPEN_ARTILLERY_ENTRY } from "./client-changelog-open-artillery.js";
import { COURT_WAGER_FIELD_ENTRY } from "./client-changelog-court-wager-field.js";
import { QUEUED_EXPANSION_POPUP_REMOVED_ENTRY } from "./client-changelog-queued-expansion-popup.js";
import { CHRONICLE_DEFEAT_MANPOWER_ENTRY } from "./client-changelog-chronicle-defeat-manpower.js";
import { DOCK_CARRIER_LOOK_ENTRY } from "./client-changelog-dock-carrier-look.js";
import { REGISTRY_CENSUS_PREREQ_ENTRY } from "./client-changelog-registry-census-prereq.js";
import { AI_TURNS_ENTRY } from "./client-changelog-ai-turns.js";
import { AI_PALISADES_ENTRY } from "./client-changelog-ai-palisades.js";
import { FRONTIER_DASHES_ENTRY } from "./client-changelog-frontier-dashes.js";
import { RIVAL_REACH_BEFORE_EXPAND_ENTRY } from "./client-changelog-rival-reach-before-expand.js";
import { RECONNECT_DROPPED_ORDERS_ENTRY } from "./client-changelog-reconnect-dropped-orders.js";
import { CLAIM_PLATE_UNDER_STRUCTURES_ENTRY } from "./client-changelog-claim-plate-under-structures.js";
import { AFC_FRONTIER_BUILD_ENTRY } from "./client-changelog-afc-frontier-build.js";
import { LENS_IN_FLIGHT_ENTRY } from "./client-changelog-lens-in-flight.js";
import { SIEGE_FIRES_ON_LAUNCH_ENTRY } from "./client-changelog-siege-fires-on-launch.js";
import { EMPIRE_BIOTA_ENTRY } from "./client-changelog-empire-biota.js";
import { SIEGE_RANGE_OUTLINE_ENTRY } from "./client-changelog-siege-range-outline.js";
import { BUSY_SERVER_ORDERS_ENTRY } from "./client-changelog-busy-server-orders.js";
import { RELIC_REACH_ENTRY } from "./client-changelog-relic-reach.js";
import { CARRIER_BEACH_EXPAND_ENTRY } from "./client-changelog-carrier-beach-expand.js";
import { SIEGE_RANGE_BY_TIER_ENTRY } from "./client-changelog-siege-range-by-tier.js";
import { SIPHON_DRAIN_ENTRY } from "./client-changelog-siphon-drain.js";
import { APP_BROWSER_SIGNIN_ENTRY } from "./client-changelog-app-browser-signin.js";
import { GREAT_PROJECT_PART_PER_CITY_ENTRY } from "./client-changelog-great-project-part-per-city.js";
import { AFC_OVER_OWN_FORTS_ENTRY } from "./client-changelog-afc-over-own-forts.js";
import { AFC_CAPTURES_FORTS_ENTRY } from "./client-changelog-afc-captures-forts.js";
import { AI_ECONOMIC_ASCENDANCY_ENTRY } from "./client-changelog-ai-economic-ascendancy.js";
import { MONUMENTAL_CITY_NAME_ENTRY } from "./client-changelog-monumental-city-name.js";
import { WORLDBREAKER_DAILY_HEADLINE_ENTRY } from "./client-changelog-worldbreaker-daily-headline.js";
import { MARCH_SHEET_TRUTH_ENTRY } from "./client-changelog-march-sheet-truth.js";
import { AFC_REGAIN_MANPOWER_ENTRY } from "./client-changelog-afc-regain-manpower.js";
import { MUSTER_POOL_DRAIN_ENTRY } from "./client-changelog-muster-pool-drain.js";
import { TRUCE_ONE_CLOCK_ENTRY } from "./client-changelog-truce-one-clock.js";
import { STALE_TRUCE_OFFERS_ENTRY } from "./client-changelog-stale-truce-offers.js";
import { HOUSE_THREAD_PHONE_ENTRY } from "./client-changelog-house-thread-phone.js";
import { AWAY_DIPLOMACY_ALERT_ENTRY } from "./client-changelog-away-diplomacy-alert.js";
import { LAST_AFC_PRICE_ENTRY } from "./client-changelog-last-afc-price.js";
import { WORLDBREAKER_AFTERMATH_ENTRY } from "./client-changelog-worldbreaker-aftermath.js";
import { WORLDBREAKER_CLEAR_VIEW_ENTRY } from "./client-changelog-worldbreaker-clear-view.js";
import { WORLDBREAKER_CRATER_SEASON_ENTRY } from "./client-changelog-worldbreaker-crater-season.js";
import { MARCH_LAST_STRIKE_ENTRY } from "./client-changelog-march-last-strike.js";
import { SCOUT_NEW_FINDS_ENTRY } from "./client-changelog-scout-new-finds.js";
import { SECOND_LIEGE_WARNING_ENTRY } from "./client-changelog-second-liege-warning.js";
import { STANDING_REGIMENTS_ENTRY } from "./client-changelog-standing-regiments.js";
import { WATCHTOWERS_REMOVED_ENTRY } from "./client-changelog-watchtowers-removed.js";
import { PAID_CRESTS_ENTRY } from "./client-changelog-paid-crests.js";
import { GILDED_CRESTS_ENTRY } from "./client-changelog-gilded-crests.js";
import { WAYSTATION_LOOKS_ENTRY } from "./client-changelog-waystation-looks.js";
import { VOID_LEGION_SOLDIER_ENTRY } from "./client-changelog-void-legion-soldier.js";
import { CREST_INSIGNIA_ENTRY } from "./client-changelog-crest-insignia.js";
import { AI_LAST_FRONT_ENTRY } from "./client-changelog-ai-last-front.js";
import { AI_STALE_PALISADES_ENTRY } from "./client-changelog-ai-stale-palisades.js";
import { VOID_LEGION_SET_ENTRY } from "./client-changelog-void-legion-set.js";
import { SHOP_OWNERSHIP_ENTRY } from "./client-changelog-shop-ownership.js";
import { CREST_BUTTON_FILL_ENTRY } from "./client-changelog-crest-button-fill.js";
import { CHROME_VANGUARD_WITHDRAWN_ENTRY } from "./client-changelog-chrome-vanguard-withdrawn.js";
import { COURT_REWORK_ENTRY } from "./client-changelog-court-rework.js";

// The newest entries, in the order they shipped; client-changelog-data.ts is at its line limit, so new entries append here.
export const DEC_12_ONWARD_CHANGELOG: ClientChangelogEntry[] = [
  {
    createdAt: 1798068135893,
    introducedIn: "2026.12.24",
    title: "Garrison bunkers now mark exposed borders",
    why: "Keep developed territory readable and show where open borders need defenders.",
    changes: [
      "Tiny bunkers appear only where garrisoned land borders neutral or rival land.",
      "Land protected by a fort perimeter uses the fort walls alone."
    ]
  },
  SIEGE_INSTALLATIONS_ENTRY,
  SIEGE_DETAIL_REVIEW_ENTRY,
  OPEN_ARTILLERY_ENTRY,
  COURT_WAGER_FIELD_ENTRY,
  QUEUED_EXPANSION_POPUP_REMOVED_ENTRY,
  CHRONICLE_DEFEAT_MANPOWER_ENTRY,
  DOCK_CARRIER_LOOK_ENTRY,
  REGISTRY_CENSUS_PREREQ_ENTRY,
  AI_TURNS_ENTRY,
  AI_PALISADES_ENTRY,
  FRONTIER_DASHES_ENTRY,
  RIVAL_REACH_BEFORE_EXPAND_ENTRY,
  RECONNECT_DROPPED_ORDERS_ENTRY,
  CLAIM_PLATE_UNDER_STRUCTURES_ENTRY,
  AFC_FRONTIER_BUILD_ENTRY,
  LENS_IN_FLIGHT_ENTRY,
  SIEGE_FIRES_ON_LAUNCH_ENTRY,
  EMPIRE_BIOTA_ENTRY,
  SIEGE_RANGE_OUTLINE_ENTRY,
  BUSY_SERVER_ORDERS_ENTRY,
  RELIC_REACH_ENTRY,
  CARRIER_BEACH_EXPAND_ENTRY,
  SIEGE_RANGE_BY_TIER_ENTRY,
  SIPHON_DRAIN_ENTRY,
  TAP_CLEARS_STALE_REACH_ENTRY,
  APP_BROWSER_SIGNIN_ENTRY,
  TOWN_PLOT_FILL_ENTRY,
  TOWN_PLOT_SLIDER_ENTRY,
  GREAT_PROJECT_PART_PER_CITY_ENTRY,
  WORLDBREAKER_CRATER_ENTRY,
  WORLDBREAKER_FOG_REVEAL_ENTRY,
  WORLDBREAKER_TARGETING_ENTRY,
  AFC_OVER_OWN_FORTS_ENTRY,
  AFC_CAPTURES_FORTS_ENTRY,
  WORLDBREAKER_BROADCAST_FIX_ENTRY,
  MARCH_RESULTS_ENTRY,
  LOSS_RETURN_ENTRY,
  TOWN_UPGRADE_FEEDBACK_ENTRY,
  PLOT_DEAD_ENDS_ENTRY,
  AI_ECONOMIC_ASCENDANCY_ENTRY,
  MONUMENTAL_CITY_NAME_ENTRY,
  WORLDBREAKER_DAILY_HEADLINE_ENTRY,
  MARCH_SHEET_TRUTH_ENTRY,
  AFC_REGAIN_MANPOWER_ENTRY,
  MUSTER_POOL_DRAIN_ENTRY,
  TRUCE_ONE_CLOCK_ENTRY,
  STALE_TRUCE_OFFERS_ENTRY,
  HOUSE_THREAD_PHONE_ENTRY,
  AWAY_DIPLOMACY_ALERT_ENTRY,
  SECOND_LIEGE_WARNING_ENTRY,
  BUILDING_INVESTMENT_ENTRY,
  STANDING_REGIMENTS_ENTRY,
  LAST_AFC_PRICE_ENTRY,
  MARCH_LAST_STRIKE_ENTRY,
  SCOUT_NEW_FINDS_ENTRY,
  WORLDBREAKER_AFTERMATH_ENTRY,
  WATCHTOWERS_REMOVED_ENTRY,
  PAID_CRESTS_ENTRY,
  GILDED_CRESTS_ENTRY,
  WAYSTATION_LOOKS_ENTRY,
  CREST_INSIGNIA_ENTRY,
  VOID_LEGION_SOLDIER_ENTRY,
  VOID_LEGION_SET_ENTRY,
  AI_LAST_FRONT_ENTRY,
  AI_STALE_PALISADES_ENTRY,
  SHOP_OWNERSHIP_ENTRY,
  CREST_BUTTON_FILL_ENTRY,
  CHROME_VANGUARD_WITHDRAWN_ENTRY,
  COURT_REWORK_ENTRY,
  WORLDBREAKER_CRATER_SEASON_ENTRY,
  WORLDBREAKER_CLEAR_VIEW_ENTRY,
  MANIFEST_COMMISSION_INSTANT_ENTRY,
  REVEAL_EMPIRE_LAND_ENTRY,
];
