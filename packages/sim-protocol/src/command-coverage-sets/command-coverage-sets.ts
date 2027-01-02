const DURABLE_COMMAND_TYPES = [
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
] as const;

// DEV_QUEUE_*/WAYPOINT_* commands mutate PlayerRuntimeSummary.devQueue/
// waypointQueue (see player-runtime-summary.ts). Those fields are now
// snapshotted (current-value, like strategicResources) into
// initialState.players[].devQueue/waypointQueue on every checkpoint and
// reseeded on boot (event-recovery-player-state.ts,
// createPlayerRuntimeSummaryFromRecovered), so they're durable across a cold
// process restart and no longer belong here.
//
// CLAIM_CONTINUATION_SET remains excluded: it mutates
// PlayerRuntimeSummary.claimContinuations, which is rebuilt fresh from
// tiles/players on every boot -- not part of the sqlite snapshot -- so it's
// durable across a mere disconnect/reconnect (the runtime process keeps
// running) but not across a cold process restart. Excluded here rather than
// from DurableCommandTypeSchema itself: it still needs normal gateway
// durable-command handling (persist, ack, replay-on-reconnect) for that
// disconnect/reconnect case, just not restart-parity coverage.
//
// EXPLORE is excluded for the same reason: a scout drone's flight lives only
// in memory (it lasts a few minutes), so a restart docks it early. RECALL_SCOUT
// only shortens that in-memory flight, so it is excluded with it. SCOUT_REPORT_SEEN
// only clears a landing report held for display (scoutLastReport, saved at the next
// checkpoint like the charges): losing it to a crash shows that report once more.
// SCOUT_CAMP_LEAD_DONE only ends the in-memory camp look a guided flight left (scout-drone-camp-lead.ts).
const NOT_RESTART_DURABLE_COMMAND_TYPES = ["CLAIM_CONTINUATION_SET", "EXPLORE", "RECALL_SCOUT", "SCOUT_REPORT_SEEN", "SCOUT_CAMP_LEAD_DONE"] as const;

const PHASE4_NON_DURABLE_COMMAND_TYPES = [
  "ATTACK_PREVIEW",
  "SET_TILE_COLOR",
  "SET_PROFILE",
  "ALLIANCE_REQUEST",
  "ALLIANCE_ACCEPT",
  "ALLIANCE_REJECT",
  "ALLIANCE_CANCEL",
  "ALLIANCE_BREAK",
  "TRUCE_REQUEST",
  "TRUCE_ACCEPT",
  "TRUCE_REJECT",
  "TRUCE_CANCEL",
  "TRUCE_BREAK",
  "FORCE_TRUCE"
] as const;

export const PHASE4_COMMAND_SURFACE_TYPES = [...DURABLE_COMMAND_TYPES, ...PHASE4_NON_DURABLE_COMMAND_TYPES] as const;
export const RESTART_PARITY_COMMAND_TYPES = DURABLE_COMMAND_TYPES.filter(
  (type): type is Exclude<(typeof DURABLE_COMMAND_TYPES)[number], (typeof NOT_RESTART_DURABLE_COMMAND_TYPES)[number]> =>
    !(NOT_RESTART_DURABLE_COMMAND_TYPES as readonly string[]).includes(type)
);
export const ACCEPTANCE_RESOLUTION_COMMAND_TYPES = DURABLE_COMMAND_TYPES;
export const RECONNECT_COMMAND_TYPES = DURABLE_COMMAND_TYPES;
