import type { ClientChangelogEntry } from "./client-changelog-data.js";
import { POLAR_ICE_CAP_ENTRY } from "./client-changelog-polar-ice-cap.js";
import { CHRONICLE_VIEWER_ENTRY } from "./client-changelog-chronicle-viewer.js";
import { APP_UPDATE_ALERT_ENTRY } from "./client-changelog-app-update-alert.js";
import { FORT_PERIMETER_COLLAPSE_ENTRY } from "./client-changelog-fort-perimeter-collapse.js";
import { AI_SIEGE_SPACING_ENTRY } from "./client-changelog-ai-siege-spacing.js";
import { MILITARY_BUILDUP_HEADLINE_ENTRY } from "./client-changelog-military-buildup-headline.js";
import { GALAXY_BUTTON_ENTRY } from "./client-changelog-galaxy-button.js";
import { ALLIED_FLAG_STAKES_ENTRY } from "./client-changelog-allied-flag-stakes.js";
import { ALLIED_FLAG_FIGHTING_ENTRY } from "./client-changelog-allied-flag-fighting.js";
import { HOSTING_SUBSCRIPTION_ENTRY } from "./client-changelog-hosting-subscription.js";
import { SHORT_SCREENS_ENTRY } from "./client-changelog-short-screens.js";
import { DRONE_DOCKED_REFUND_ENTRY } from "./client-changelog-drone-docked-refund.js";
import { REMOVE_CONFIRM_ENTRY } from "./client-changelog-remove-confirm.js";
import { PLOT_REMOVE_ENTRY } from "./client-changelog-plot-remove.js";
import { HOUSE_THREAD_TIDY_ENTRY } from "./client-changelog-house-thread-tidy.js";
import { REQUIREMENTS_BEFORE_PAY_ENTRY } from "./client-changelog-requirements-before-pay.js";
import { HOSTING_WALKTHROUGH_ENTRY } from "./client-changelog-hosting-walkthrough.js";
import { PLOT_PICK_CLARITY_ENTRY } from "./client-changelog-plot-pick-clarity.js";
import { ATTACK_COST_ENTRY } from "./client-changelog-attack-cost.js";
import { ACCEPTED_ORDERS_ENTRY } from "./client-changelog-accepted-orders.js";
import { FLAG_AWAITING_ORDERS_ENTRY } from "./client-changelog-flag-awaiting-orders.js";
import { FLAG_MENU_OPENS_ENTRY } from "./client-changelog-flag-menu-opens.js";
import { MINIMAP_RELIC_PRESS_ENTRY } from "./client-changelog-minimap-relic-press.js";
import { PLAIN_QUEUE_WORDING_ENTRY } from "./client-changelog-plain-queue-wording.js";
import { DIPLOMACY_EXPLAINS_ENTRY } from "./client-changelog-diplomacy-explains.js";
import { SPACE_VIEW_CLUTTER_ENTRY } from "./client-changelog-space-view-clutter.js";
import { TRUCE_PRICE_WHY_ENTRY } from "./client-changelog-truce-price-why.js";
import { SURVEY_VIEW_PHONE_ENTRY } from "./client-changelog-survey-view-phone.js";
import { SWORN_NO_TRUCE_ENTRY } from "./client-changelog-sworn-no-truce.js";
import { COURT_SHOP_ENTRY } from "./client-changelog-court-shop.js";
import { ECONOMIC_ASCENDANCY_SHARE_ENTRY } from "./client-changelog-economic-ascendancy-share.js";
import { BIOTA_FIX_BUTTON_ENTRY } from "./client-changelog-biota-fix-button.js";
import { CHARTER_DIAGONAL_ROAD_ENTRY } from "./client-changelog-charter-diagonal-road.js";
import { CHARTER_ROAD_PRICING_ENTRY } from "./client-changelog-charter-road-pricing.js";
import { RECONNECT_STALE_REACH_ENTRY } from "./client-changelog-reconnect-stale-reach.js";
import { SECTOR_STANDINGS_NAMES_ENTRY } from "./client-changelog-sector-standings-names.js";
import { PHOTO_MODE_VALUABLES_ENTRY } from "./client-changelog-photo-mode-valuables.js";
import { GOLDEN_B_ICON_ENTRY } from "./client-changelog-golden-b-icon.js";
import { BORDER_MAP_ICON_ENTRY } from "./client-changelog-border-map-icon.js";
import { REFINERY_SHEET_CLOSE_ENTRY } from "./client-changelog-refinery-sheet-close.js";
import { GARRISON_OWN_REACH_ENTRY } from "./client-changelog-garrison-own-reach.js";
import { ABILITY_PHYSICS_FX_ENTRY, BOMBARD_PHYSICS_ENTRY } from "./client-changelog-bombard-physics.js";
import { MANPOWER_BATCH_NOTIFICATION_ENTRY, NOTIFICATIONS_SETTINGS_RENAME_ENTRY } from "./client-changelog-manpower-batch-notification.js";
import { SPACE_STANDINGS_ENTRY } from "./client-changelog-space-standings.js";
import { MUSTER_SOLDIERS_BEHIND_FLAG_ENTRY } from "./client-changelog-muster-soldiers-behind-flag.js";

// Entries from 8 December on; client-changelog-dec-04.ts is at its line limit, so new days append here.
export const DEC_08_ONWARD_CHANGELOG: ClientChangelogEntry[] = [
  { ...GALAXY_BUTTON_ENTRY, createdAt: 1796721579922 },
  { ...HOSTING_SUBSCRIPTION_ENTRY, createdAt: 1796722533013 },
  { ...PLOT_REMOVE_ENTRY, createdAt: 1796768904544 },
  { ...REMOVE_CONFIRM_ENTRY, createdAt: 1796769090438 },
  { ...ALLIED_FLAG_FIGHTING_ENTRY, createdAt: 1796769184197 },
  { ...DRONE_DOCKED_REFUND_ENTRY, createdAt: 1796769307167 },
  { ...SHORT_SCREENS_ENTRY, createdAt: 1796770279011 },
  { ...HOUSE_THREAD_TIDY_ENTRY, createdAt: 1796772226082 },
  { ...REQUIREMENTS_BEFORE_PAY_ENTRY, createdAt: 1796803047273 },
  { ...ATTACK_COST_ENTRY, createdAt: 1796803202956 },
  { ...ACCEPTED_ORDERS_ENTRY, createdAt: 1796803254596 },
  { ...FLAG_AWAITING_ORDERS_ENTRY, createdAt: 1796845762151 },
  { ...FLAG_MENU_OPENS_ENTRY, createdAt: 1796847086456 },
  { ...MINIMAP_RELIC_PRESS_ENTRY, createdAt: 1796847551921 },
  { ...SWORN_NO_TRUCE_ENTRY, createdAt: 1796847748350 },
  { ...ECONOMIC_ASCENDANCY_SHARE_ENTRY, createdAt: 1796850249632 },
  { ...MILITARY_BUILDUP_HEADLINE_ENTRY, createdAt: 1796901287232 },
  { ...ALLIED_FLAG_STAKES_ENTRY, createdAt: 1796901304748 },
  { ...PLAIN_QUEUE_WORDING_ENTRY, createdAt: 1796931863760 },
  { ...SURVEY_VIEW_PHONE_ENTRY, createdAt: 1796932389682 },
  { ...DIPLOMACY_EXPLAINS_ENTRY, createdAt: 1796932751913 },
  { ...TRUCE_PRICE_WHY_ENTRY, createdAt: 1797024879918 },
  { ...PLOT_PICK_CLARITY_ENTRY, createdAt: 1797025544402 },
  { ...BIOTA_FIX_BUTTON_ENTRY, createdAt: 1797026228005 },
  { ...CHARTER_DIAGONAL_ROAD_ENTRY, createdAt: 1797026416756 },
  { ...SPACE_VIEW_CLUTTER_ENTRY, createdAt: 1797026850565 },
  { ...COURT_SHOP_ENTRY, createdAt: 1797027358797 },
  { ...HOSTING_WALKTHROUGH_ENTRY, createdAt: 1797027827690 },
  { ...RECONNECT_STALE_REACH_ENTRY, createdAt: 1797028169591 },
  { ...CHARTER_ROAD_PRICING_ENTRY, createdAt: 1797028889705 },
  { ...SECTOR_STANDINGS_NAMES_ENTRY, createdAt: 1797058033571 },
  { ...PHOTO_MODE_VALUABLES_ENTRY, createdAt: 1797060865451 },
  { ...GOLDEN_B_ICON_ENTRY, createdAt: 1797065372794 },
  { ...APP_UPDATE_ALERT_ENTRY, createdAt: 1797067544663 },
  { ...MANPOWER_BATCH_NOTIFICATION_ENTRY, createdAt: 1797089098853 },
  { ...NOTIFICATIONS_SETTINGS_RENAME_ENTRY, createdAt: 1797100782608 },
  { ...REFINERY_SHEET_CLOSE_ENTRY, createdAt: 1797068337198 },
  { ...FORT_PERIMETER_COLLAPSE_ENTRY, createdAt: 1797068002024 },
  { ...GARRISON_OWN_REACH_ENTRY, createdAt: 1797077431709 },
  { ...CHRONICLE_VIEWER_ENTRY, createdAt: 1797078098884 },
  { ...AI_SIEGE_SPACING_ENTRY, createdAt: 1797083031365 },
  { ...SPACE_STANDINGS_ENTRY, createdAt: 1797089721858 },
  { ...BOMBARD_PHYSICS_ENTRY, createdAt: 1797090077493 },
  { ...ABILITY_PHYSICS_FX_ENTRY, createdAt: 1797095417204 },
  { ...BORDER_MAP_ICON_ENTRY, createdAt: 1797116244879 },
  { ...POLAR_ICE_CAP_ENTRY, createdAt: 1797241630380 },
  {
    introducedIn: "2026.12.16",
    createdAt: 1797460506470,
    title: "Log Out always in view",
    why: "New Settings buttons pushed Log Out off the bottom of the menu.",
    changes: ["Log Out stays pinned to the bottom of Settings"]
  },
  { ...MUSTER_SOLDIERS_BEHIND_FLAG_ENTRY, createdAt: 1797460541588 }
];
