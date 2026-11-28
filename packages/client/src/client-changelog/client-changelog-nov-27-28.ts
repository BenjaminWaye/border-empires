// Entries from 27-28 Nov 2026, split out of client-changelog-data.ts (500-line limit, AGENTS.md).
import type { ClientChangelogEntry } from "./client-changelog-data.js";
import { GUIDE_FOOD_STEP_ENDS_ENTRY } from "./client-changelog-guide-food-step-ends.js";
import { GUIDE_ISLAND_DOCK_ENTRY } from "./client-changelog-guide-island-dock.js";
import { ATTACK_EN_ROUTE_ENTRY } from "./client-changelog-attack-en-route.js";
import { INSURGENTS_ENTRY } from "./client-changelog-insurgents.js";
import { INSURGENT_FIXES_ENTRY } from "./client-changelog-insurgent-fixes.js";
import { SETTINGS_MENU_TIDY_ENTRY } from "./client-changelog-settings-menu-tidy.js";
import { GUIDE_FIRST_BATTLE_ENTRY } from "./client-changelog-guide-first-battle.js";
import { LANDING_WAIT_ENTRY } from "./client-changelog-landing-wait.js";
import { ANALYTICS_CONSENT_ENTRY } from "./client-changelog-analytics-consent.js";
import { ACTION_CONFIRMATIONS_ENTRY } from "./client-changelog-action-confirmations.js";
import { F15_R4_TOWN_COIN_ENTRY } from "./client-changelog-f15-r4-town-coin.js";
import { NUMBER_AGREEMENT_ENTRY } from "./client-changelog-number-agreement.js";
import { FIRST15_GUIDE_CAMERA_ENTRY } from "./client-changelog-first15-guide-camera.js";
import { CONTEST_START_PROGRESS_ENTRY } from "./client-changelog-contest-start-progress.js";
import { FIRST15_HUD_EXPLAIN_ENTRY } from "./client-changelog-first15-hud-explain.js";
import { GUIDE_MANUFACTORY_BUILD_LIST_ENTRY } from "./client-changelog-guide-manufactory-build-list.js";
import { SINGLE_RECONNECT_NOTICE_ENTRY } from "./client-changelog-single-reconnect-notice.js";
import { COLOUR_CHECK_LAG_ENTRY } from "./client-changelog-colour-check-lag.js";
import { POPUPS_WAIT_THEIR_TURN_ENTRY } from "./client-changelog-popups-wait-their-turn.js";
import { F15_PLACEMENT_TOWN_ENTRY } from "./client-changelog-f15-placement-town.js";
import { WORLD_MAP_ENTRY } from "./client-changelog-world-map.js";
import { OFFER_NOTES_ENTRY } from "./client-changelog-offer-notes.js";
import { INSURGENT_MARCH_ENTRY } from "./client-changelog-insurgent-march.js";
import { GUIDE_CLEARS_VICTORY_RACE_ENTRY } from "./client-changelog-guide-clears-victory-race.js";
import { HOUSE_IDENTITY_ENTRY } from "./client-changelog-house-identity.js";
import { SURVEY_PIN_TAP_ENTRY } from "./client-changelog-survey-pin-tap.js";
import { FIRST_BATTLE_FIXES_ENTRY } from "./client-changelog-first-battle-fixes.js";
import { GUIDE_FOOD_SLOT_FARM_PLOT_ENTRY } from "./client-changelog-guide-food-slot-farm-plot.js";
import { F15_R2_DIPLOMACY_ENTRY } from "./client-changelog-f15-r2-diplomacy.js";
import { F15_R2_SWEEP_ENTRY } from "./client-changelog-f15-r2-sweep.js";
import { F15_FED_REFRESH_ENTRY } from "./client-changelog-f15-fed-refresh.js";
import { GUIDE_CHOICE_ENTRY } from "./client-changelog-guide-choice.js";
import { F15_R3_GUIDE_COUNT_ENTRY } from "./client-changelog-f15-r3-guide-count.js";
import { F15_R3_SWEEP_ENTRY } from "./client-changelog-f15-r3-sweep.js";
import { UI_SCREENS_POLISH_ENTRY } from "./client-changelog-ui-screens-polish.js";
import { UI_HUD_POLISH_ENTRY } from "./client-changelog-ui-hud-polish.js";
import { UI_DIALOGS_POLISH_ENTRY } from "./client-changelog-ui-dialogs-polish.js";
import { UI_AUTH_POLISH_ENTRY } from "./client-changelog-ui-auth-polish.js";
import { UI_SETTINGS_POLISH_ENTRY } from "./client-changelog-ui-settings-polish.js";
import { AI_ENVOY_ENTRY } from "./client-changelog-ai-envoy.js";
import { HOUSE_THREADS_ENTRY } from "./client-changelog-house-threads.js";
import { FUNNEL_CONSENT_ENTRY } from "./client-changelog-funnel-consent.js";
import { PRIVACY_POLICY_ENTRY } from "./client-changelog-privacy-policy.js";

export const NOV_27_28_CHANGELOG: ClientChangelogEntry[] = [
  { ...GUIDE_ISLAND_DOCK_ENTRY, createdAt: 1795779416929, },
  { ...ATTACK_EN_ROUTE_ENTRY, createdAt: 1795779638841, },
  { ...INSURGENTS_ENTRY, createdAt: 1795780690085, },
  { ...SETTINGS_MENU_TIDY_ENTRY, createdAt: 1795792563517, },
  { ...LANDING_WAIT_ENTRY, createdAt: 1795824207646, },
  { ...ANALYTICS_CONSENT_ENTRY, createdAt: 1795825991167, },
  { ...POPUPS_WAIT_THEIR_TURN_ENTRY, createdAt: 1795849065496, },
  { ...NUMBER_AGREEMENT_ENTRY, createdAt: 1795849095118, },
  { ...ACTION_CONFIRMATIONS_ENTRY, createdAt: 1795850372760, },
  { ...FIRST15_GUIDE_CAMERA_ENTRY, createdAt: 1795851462394, },
  { ...INSURGENT_MARCH_ENTRY, createdAt: 1795861349536, },
  { ...CONTEST_START_PROGRESS_ENTRY, createdAt: 1795864610913, },
  { ...OFFER_NOTES_ENTRY, createdAt: 1795864788087, },
  { ...WORLD_MAP_ENTRY, createdAt: 1795864854861, },
  { ...FIRST15_HUD_EXPLAIN_ENTRY, createdAt: 1795865152971, },
  { ...F15_PLACEMENT_TOWN_ENTRY, createdAt: 1795865360884, },
  { ...GUIDE_FIRST_BATTLE_ENTRY, createdAt: 1795865424860, },
  { ...HOUSE_IDENTITY_ENTRY, createdAt: 1795865620294, },
  { ...SURVEY_PIN_TAP_ENTRY, createdAt: 1795865768993, },
  { ...GUIDE_MANUFACTORY_BUILD_LIST_ENTRY, createdAt: 1795866260277, },
  { ...GUIDE_CLEARS_VICTORY_RACE_ENTRY, createdAt: 1795866694068, },
  { ...SINGLE_RECONNECT_NOTICE_ENTRY, createdAt: 1795867136428, },
  { ...FIRST_BATTLE_FIXES_ENTRY, createdAt: 1795881188293, },
  { ...GUIDE_FOOD_SLOT_FARM_PLOT_ENTRY, createdAt: 1795882554717, },
  { ...F15_R2_DIPLOMACY_ENTRY, createdAt: 1795883602630, },
  { ...F15_R2_SWEEP_ENTRY, createdAt: 1795892721920, },
  { ...F15_FED_REFRESH_ENTRY, createdAt: 1795893880093, },
  { ...GUIDE_CHOICE_ENTRY, createdAt: 1795894245754, },
  COLOUR_CHECK_LAG_ENTRY,
  { ...INSURGENT_FIXES_ENTRY, createdAt: 1795888682977, },
  { ...F15_R3_GUIDE_COUNT_ENTRY, createdAt: 1795901281160, },
  { ...F15_R3_SWEEP_ENTRY, createdAt: 1795911034101, },
  { ...UI_SCREENS_POLISH_ENTRY, createdAt: 1795901614616, },
  { ...UI_HUD_POLISH_ENTRY, createdAt: 1795897297402, },
  { ...UI_DIALOGS_POLISH_ENTRY, createdAt: 1795903822981, },
  { ...UI_AUTH_POLISH_ENTRY, createdAt: 1795906252504, },
  { ...UI_SETTINGS_POLISH_ENTRY, createdAt: 1795908476828, },
  { ...AI_ENVOY_ENTRY, createdAt: 1795942044150, },
  { ...HOUSE_THREADS_ENTRY, createdAt: 1795942064525, },
  { ...F15_R4_TOWN_COIN_ENTRY, createdAt: 1795956349276, },
  { ...GUIDE_FOOD_STEP_ENDS_ENTRY, createdAt: 1795958121837, },
  { ...FUNNEL_CONSENT_ENTRY, createdAt: 1795865286673, },
  { ...PRIVACY_POLICY_ENTRY, createdAt: 1795865689046, },
];
