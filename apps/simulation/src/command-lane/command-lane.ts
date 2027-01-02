import type { CommandEnvelope } from "@border-empires/sim-protocol";

export type QueueLane = "human_interactive" | "human_noninteractive" | "system" | "ai";

export const laneForCommand = (command: Pick<CommandEnvelope, "type" | "sessionId">): QueueLane => {
  if (command.sessionId.startsWith("ai-runtime:")) return "ai";
  if (command.sessionId.startsWith("system-runtime:")) return "system";

  switch (command.type) {
    case "ATTACK":
    case "EXPAND":
    case "SETTLE":
    case "BUILD_FORT":
    case "BUILD_OBSERVATORY":
    case "BUILD_SIEGE_BATTERY":
    case "SET_MUSTER":
    case "CLEAR_MUSTER":
    case "UPGRADE_MUSTER_CAP":
    case "BUILD_ECONOMIC_STRUCTURE":
    case "CANCEL_FORT_BUILD":
    case "CANCEL_STRUCTURE_BUILD":
    case "RUSH_BUY":
    case "CANCEL_SETTLE":
    case "REMOVE_STRUCTURE":
    case "CANCEL_SIEGE_BATTERY_BUILD":
    case "CANCEL_CAPTURE":
    case "UNCAPTURE_TILE":
    case "WITHDRAW_AND_REDEPLOY":
    case "REDEPLOY_HOUSE":
    case "SET_CONVERTER_STRUCTURE_ENABLED":
    case "SET_CONVERTER_STRUCTURE_MODE":
    case "ASSIGN_REFINERY_FIELD":
    case "SET_TOWN_FOCUS":
    case "SET_OBSERVATORY_ENABLED":
    case "REVEAL_EMPIRE":
    case "REVEAL_EMPIRE_STATS":
    case "SURVEY_SWEEP":
    case "AETHER_LANCE":
    case "AETHER_EMP":
    case "SUPPRESS_AETHER_TOWER":
    case "HIJACK_AETHER_TOWER":
    case "RECRUIT_ANCILLARIES":
    case "SHIP_SALVAGE_TO_COURT":
    case "ACTIVATE_WAYSTATION":
    case "FORCED_ANCILLARIFICATION":
    case "CAST_AETHER_BRIDGE":
    case "CAST_AETHER_WALL":
    case "SIPHON_TILE":
    case "PURGE_SIPHON":
    case "CANCEL_SIPHON":
    case "CREATE_MOUNTAIN":
    case "REMOVE_MOUNTAIN":
    case "RETORT_RECAST":
    case "BUILD_AFC":
    case "CALL_DOWN_AFC":
    case "REDEPLOY_AFC_MODULE":
    case "SKY_DOCK_BOMBARD":
    case "IMPERIAL_EXCHANGE_LEVY":
    case "AEGIS_LOCK":
    case "ASTRAL_DOCK_LAUNCH":
    case "SOVEREIGN_SIEGE_ENGINE_STRIKE":
    case "TITANIUM_LEVY_MUSTER":
      return "human_interactive";
    case "CHOOSE_TECH":
    case "CHOOSE_DOMAIN":
    case "SET_AUTO_SETTLE_PREFS":
    case "NAME_ISLAND":
    case "CHOOSE_HOUSE_CHARGES":
    case "TRAIN_REGIMENT":
    case "SEND_REGIMENT":
    case "EXPLORE":
    case "RECALL_SCOUT":
    case "SCOUT_REPORT_SEEN":
    case "SCOUT_CAMP_LEAD_DONE":
    case "UPGRADE_TOWN_TIER":
    case "WATCH_MUSTER":
    case "UNWATCH_MUSTER":
    case "DEV_QUEUE_ENQUEUE":
    case "DEV_QUEUE_CANCEL":
    case "DEV_QUEUE_MOVE_TO_FRONT":
    case "WAYPOINT_ENQUEUE":
    case "WAYPOINT_CANCEL":
    case "WAYPOINT_CANCEL_ALL":
    case "CLAIM_CONTINUATION_SET":
      return "human_noninteractive";
    default:
      return "system";
  }
};
