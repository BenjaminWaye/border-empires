import { z } from "zod";

export const DurableCommandTypeSchema = z.enum([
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
  "AEGIS_LOCK",
  "ASTRAL_DOCK_LAUNCH",
  "TITANIUM_LEVY_MUSTER",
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
]);

export type DurableCommandType = z.infer<typeof DurableCommandTypeSchema>;

export const ClientCommandEnvelopeSchema = z.object({
  commandId: z.string().min(1),
  clientSeq: z.number().int().nonnegative(),
  issuedAt: z.number().int().nonnegative(),
  type: DurableCommandTypeSchema,
  payload: z.record(z.string(), z.unknown())
});

export type ClientCommandEnvelope = z.infer<typeof ClientCommandEnvelopeSchema>;

export type CommandQueuedMessage = {
  type: "COMMAND_QUEUED";
  commandId: string;
  clientSeq: number;
};

export type ActionAcceptedMessage = {
  type: "ACTION_ACCEPTED";
  commandId: string;
  actionType: Extract<DurableCommandType, "ATTACK" | "EXPAND">;
  origin: { x: number; y: number };
  target: { x: number; y: number };
  resolvesAt: number;
  // Gateway wall clock when this was sent; the client uses it to convert
  // resolvesAt/transitEndsAt to its own (possibly skewed) clock.
  serverNow?: number;
  // ADVANCE/MARCH auto-fire's own mechanical travel-time delay (see
  // runtime-frontier-command.ts) -- present for both ATTACK and EXPAND, but
  // an ATTACK also gets its own separate COMBAT_START message carrying the
  // same pair, since COMBAT_START is never sent for EXPAND. transitEndsAt is
  // when the funding flag's company finishes marching to the launch tile;
  // musterOrigin is that flag's own tile, for the client to visualize the
  // march (client-map-3d-muster-transit-overlay.ts).
  transitEndsAt?: number;
  musterOrigin?: { x: number; y: number };
};

export type CommandRejectedMessage = {
  type: "ERROR";
  commandId?: string;
  code: string;
  message: string;
  // Present when code === "SEASON_PENDING": the season's scheduled start
  // time (epoch ms). See handle-join-season-message.ts / SEASON_PENDING.
  scheduledStartAt?: number;
};
