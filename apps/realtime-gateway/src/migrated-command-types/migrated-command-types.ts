import type { SupportedClientMessageType } from "../supported-client-messages/supported-client-messages.js";

// Client message types that the rewrite gateway turns into a durable/frontier
// command (submitDurableCommand or submitFrontierCommand). This is the single
// source of truth for that set: gateway-app.ts previously kept two
// independently-maintained copies of this list (one to build the "ignored
// legacy message" set, one to gate the final dispatch switch) and they had
// drifted — AEGIS_LOCK and ASTRAL_DOCK_LAUNCH were present in the dispatch
// gate but missing from the legacy-ignore exclusion, so both message types
// were silently swallowed as "ignored legacy" before ever reaching their
// handlers. Keep this list in sync with the dispatch switch in gateway-app.ts.
// Typed against SupportedClientMessageType at authoring time (so a typo'd
// entry fails to compile) but exposed as ReadonlySet<string>: gateway-app.ts
// checks this against the full ClientMessageSchema message.type union, which
// is a superset of supportedClientMessageTypes.
const migratedDurableCommandTypesList: readonly SupportedClientMessageType[] = [
  "ATTACK",
  "EXPAND",
  "SETTLE",
  "BUILD_FORT",
  "BUILD_OBSERVATORY",
  "BUILD_SIEGE_BATTERY",
  "BUILD_ECONOMIC_STRUCTURE",
  "CANCEL_FORT_BUILD",
  "CANCEL_STRUCTURE_BUILD",
  "RUSH_BUY",
  "CANCEL_SETTLE",
  "REMOVE_STRUCTURE",
  "CANCEL_SIEGE_BATTERY_BUILD",
  "CANCEL_CAPTURE",
  "UNCAPTURE_TILE",
  "CHOOSE_TECH",
  "CHOOSE_DOMAIN",
  "SET_CONVERTER_STRUCTURE_ENABLED",
  "SET_CONVERTER_STRUCTURE_MODE",
  "ASSIGN_REFINERY_FIELD",
  "SET_TOWN_FOCUS",
  "SET_OBSERVATORY_ENABLED",
  "REVEAL_EMPIRE",
  "REVEAL_EMPIRE_STATS",
  "SURVEY_SWEEP",
  "AETHER_LANCE",
  "AETHER_EMP",
  "SUPPRESS_AETHER_TOWER",
  "HIJACK_AETHER_TOWER",
  "RECRUIT_ANCILLARIES",
  "SHIP_SALVAGE_TO_COURT",
  "ACTIVATE_WAYSTATION",
  "FORCED_ANCILLARIFICATION",
  "CAST_AETHER_BRIDGE",
  "CAST_AETHER_WALL",
  "SIPHON_TILE",
  "PURGE_SIPHON",
  "CANCEL_SIPHON",
  "CREATE_MOUNTAIN",
  "REMOVE_MOUNTAIN",
  "RETORT_RECAST",
  "REDEPLOY_AFC_MODULE",
  "BUILD_AFC",
  "CALL_DOWN_AFC",
  "WITHDRAW_AND_REDEPLOY",
  "REDEPLOY_HOUSE",
  "SKY_DOCK_BOMBARD",
  "IMPERIAL_EXCHANGE_LEVY",
  "SOVEREIGN_SIEGE_ENGINE_STRIKE",
  "TITANIUM_LEVY_MUSTER",
  "AEGIS_LOCK",
  "ASTRAL_DOCK_LAUNCH",
  "UPGRADE_TOWN_TIER",
  "SET_MUSTER",
  "CLEAR_MUSTER",
  "UPGRADE_MUSTER_CAP",
  "WATCH_MUSTER",
  "UNWATCH_MUSTER",
  "DEV_QUEUE_ENQUEUE",
  "DEV_QUEUE_CANCEL",
  "DEV_QUEUE_MOVE_TO_FRONT",
  "WAYPOINT_ENQUEUE",
  "WAYPOINT_CANCEL",
  "WAYPOINT_CANCEL_ALL",
  "CLAIM_CONTINUATION_SET",
  "SET_AUTO_SETTLE_PREFS",
  "NAME_ISLAND",
  "CHOOSE_HOUSE_CHARGES",
  "TRAIN_REGIMENT",
  "SEND_REGIMENT",
  "EXPLORE",
  "RECALL_SCOUT",
  "SCOUT_REPORT_SEEN",
  "SCOUT_CAMP_LEAD_DONE"
];

export const migratedDurableCommandTypes: ReadonlySet<string> = new Set(migratedDurableCommandTypesList);
