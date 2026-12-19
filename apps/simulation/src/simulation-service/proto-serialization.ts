import { type FrontierDecayKind, type ProspectSignature } from "@border-empires/shared";
import { DIPLOMACY_SETTLEMENT_COMMAND_PREFIX, type SimulationEvent, type TileOverlayJsonFields, type TileOverlayProtoFields } from "@border-empires/sim-protocol";
import { overlayCamelClearFields, overlaySnakeClearFields, overlaySnakeTruthyFields } from "./proto-overlay-fields.js";

export type TileDeltaBatchTile = Extract<SimulationEvent, { eventType: "TILE_DELTA_BATCH" }>["tileDeltas"][number];

export type ProtoSimulationEvent = {
  event_type: string;
  command_id: string;
  player_id: string;
  message_type?: string;
  action_type: string;
  origin_x: number;
  origin_y: number;
  target_x: number;
  target_y: number;
  resolves_at: number;
  code: string;
  message: string;
  attacker_won: boolean;
  transit_ends_at?: number;
  muster_origin_x?: number;
  muster_origin_y?: number;
  manpower_delta?: number;
  pillaged_gold?: number;
  pillaged_strategic_json?: string;
  combat_result_json?: string;
  collect_mode?: string;
  gold?: number;
  strategic_json?: string;
  tiles?: number;
  collect_x?: number;
  collect_y?: number;
  payload_json?: string;
  tile_deltas: Array<{
    x: number;
    y: number;
    terrain?: string | undefined;
    resource?: string | undefined;
    dock_id?: string | undefined;
    owner_id?: string | undefined;
    ownership_state?: string | undefined;
    reach_owner_id?: string | undefined;
    frontier_decay_at?: number | undefined;
    town_json?: string | undefined;
    town_type?: string | undefined;
    town_name?: string | undefined;
    town_population_tier?: string | undefined;
    breach_shock_until?: number | undefined;
    capture_hold_until?: number | undefined;
    war_scar_level?: number | undefined;
    war_scar_until?: number | undefined;
    razed_wreck_until?: number | undefined;
    razed_wreck?: string | undefined;
    camp_id?: string | undefined;
    visibility_state?: string | undefined;
    ownership_clear_only?: boolean;
    combat_json?: string | undefined;
  } & TileOverlayProtoFields>;
  tileDeltas?: Array<{
    x: number;
    y: number;
    terrain?: string | undefined;
    resource?: string | undefined;
    prospectSignature?: ProspectSignature | undefined;
    dockId?: string | undefined;
    ownerId?: string | null | undefined;
    ownershipState?: string | null | undefined;
    reachOwnerId?: string | null | undefined;
    frontierDecayAt?: number | null | undefined;
    frontierDecayKind?: FrontierDecayKind | null | undefined;
    townJson?: string | undefined;
    townType?: string | undefined;
    townName?: string | undefined;
    townPopulationTier?: string | undefined;
    breachShockUntil?: number | null | undefined;
    captureHoldUntil?: number | null | undefined;
    warScarLevel?: number | null | undefined;
    warScarUntil?: number | null | undefined;
    razedWreckUntil?: number | null | undefined;
    razedWreck?: string | null | undefined;
    campId?: string | null | undefined;
    yieldRate?: { goldPerMinute?: number } | undefined;
    visibilityState?: string | undefined;
    ownershipClearOnly?: boolean | undefined;
    combatJson?: string | undefined;
  } & TileOverlayJsonFields>;
  count?: number;
  cancelled_command_ids?: string[];
};

// Event types that exist purely for in-sim bookkeeping (replay anchors,
// snapshot reconstruction, etc.) and have no client-facing audience. Writing
// them to the gRPC stream wastes bandwidth and — because the gateway proto
// shape is flat — has historically tripped consumers into mis-tagging them
// as empty-code COMMAND_REJECTED. Filter them at the wire boundary so the
// gateway never sees them in the first place.
export const WIRE_INTERNAL_EVENT_TYPES: ReadonlySet<SimulationEvent["eventType"]> = new Set([
  "SETTLEMENT_STARTED",
  "REACH_BORDER_CHANGED"
]);

export const isWireInternalEvent = (event: SimulationEvent): boolean =>
  WIRE_INTERNAL_EVENT_TYPES.has(event.eventType);

/** The player id of an event meant for every connected player rather than one. */
export const BROADCAST_PLAYER_ID = "__broadcast__";

// Events normally reach the gateway only for subscribed (connected) players,
// and most players, every AI included, are offline at any moment. A deal/gift
// payment is filed under its target, yet the gateway awaits its verdict
// whether or not that target is online: dropping it left every payment to an
// offline empire hanging until the 30s settlement timeout.
//
// A "__broadcast__" player message (Worldbreaker Shot announcement, scorch
// marks and craters) is for every connected player, and no one ever subscribes
// as "__broadcast__": dropping it here meant nobody saw the shot charge, fire
// or land, nor the crater it left. The gateway fans it out to every socket.
export const streamsWithoutSubscriber = (event: SimulationEvent): boolean =>
  (event.eventType === "PLAYER_MESSAGE" && event.playerId === BROADCAST_PLAYER_ID) ||
  ((event.eventType === "COMMAND_RESOLVED" || event.eventType === "COMMAND_REJECTED") &&
    event.commandId.startsWith(DIPLOMACY_SETTLEMENT_COMMAND_PREFIX));

export const toProtoEvent = (value: SimulationEvent): ProtoSimulationEvent => ({
  event_type: value.eventType,
  command_id: value.commandId,
  player_id: value.playerId,
  ...("messageType" in value ? { message_type: value.messageType } : {}),
  action_type: "actionType" in value ? value.actionType : "",
  origin_x: "originX" in value ? value.originX : 0,
  origin_y: "originY" in value ? value.originY : 0,
  target_x: "targetX" in value ? value.targetX : 0,
  target_y: "targetY" in value ? value.targetY : 0,
  resolves_at: "resolvesAt" in value ? value.resolvesAt : 0,
  code: "code" in value ? value.code : "",
  message: "message" in value ? value.message : "",
  attacker_won: "attackerWon" in value ? value.attackerWon : false,
  ...("transitEndsAt" in value && typeof value.transitEndsAt === "number" ? { transit_ends_at: value.transitEndsAt } : {}),
  ...("musterOriginX" in value && typeof value.musterOriginX === "number" ? { muster_origin_x: value.musterOriginX } : {}),
  ...("musterOriginY" in value && typeof value.musterOriginY === "number" ? { muster_origin_y: value.musterOriginY } : {}),
  ...("manpowerDelta" in value && typeof value.manpowerDelta === "number" ? { manpower_delta: value.manpowerDelta } : {}),
  ...("pillagedGold" in value && typeof value.pillagedGold === "number" ? { pillaged_gold: value.pillagedGold } : {}),
  ...("pillagedStrategic" in value && value.pillagedStrategic ? { pillaged_strategic_json: JSON.stringify(value.pillagedStrategic) } : {}),
  ...("combatResult" in value && value.combatResult ? { combat_result_json: JSON.stringify(value.combatResult) } : {}),
  ...(value.eventType === "COLLECT_RESULT"
    ? {
        collect_mode: value.mode,
        gold: value.gold,
        strategic_json: JSON.stringify(value.strategic),
        tiles: value.tiles,
        ...(typeof value.x === "number" ? { collect_x: value.x } : {}),
        ...(typeof value.y === "number" ? { collect_y: value.y } : {})
      }
    : {}),
  ...(value.eventType === "TECH_UPDATE" || value.eventType === "DOMAIN_UPDATE" || value.eventType === "PLAYER_MESSAGE"
    ? { payload_json: value.payloadJson }
    : {}),
  ...(value.eventType === "COMBAT_CANCELLED"
    ? {
        count: value.count,
        cancelled_command_ids: value.cancelledCommandIds ?? []
      }
    : {}),
  tile_deltas:
    value.eventType === "TILE_DELTA_BATCH"
      ? value.tileDeltas.map((tile: TileDeltaBatchTile) => ({
          x: tile.x,
          y: tile.y,
          ...(tile.terrain ? { terrain: tile.terrain } : {}),
          ...("resource" in tile ? { resource: tile.resource ?? "" } : {}),
          ...(tile.prospectSignature ? { prospect_signature: tile.prospectSignature } : {}),
          ...(tile.dockId ? { dock_id: tile.dockId } : {}),
          ...("ownerId" in tile ? { owner_id: tile.ownerId ?? "" } : {}),
          ...("ownershipState" in tile ? { ownership_state: tile.ownershipState ?? "" } : {}),
          ...("reachOwnerId" in tile ? { reach_owner_id: tile.reachOwnerId ?? "" } : {}),
          ...("frontierDecayAt" in tile ? { frontier_decay_at: tile.frontierDecayAt ?? 0 } : {}),
          ...("frontierDecayKind" in tile ? { frontier_decay_kind: tile.frontierDecayKind ?? "" } : {}),
          ...("townJson" in tile ? { town_json: tile.townJson ?? "" } : {}),
          ...(tile.townType ? { town_type: tile.townType } : {}),
          ...(tile.townName ? { town_name: tile.townName } : {}),
          ...(tile.townPopulationTier ? { town_population_tier: tile.townPopulationTier } : {}),
          ...overlaySnakeClearFields(tile),
          ...("breachShockUntil" in tile ? { breach_shock_until: tile.breachShockUntil ?? 0 } : {}),
          ...("captureHoldUntil" in tile ? { capture_hold_until: tile.captureHoldUntil ?? 0 } : {}),
          ...("warScarLevel" in tile ? { war_scar_level: tile.warScarLevel ?? 0 } : {}),
          ...("warScarUntil" in tile ? { war_scar_until: tile.warScarUntil ?? 0 } : {}),
          ...("razedWreckUntil" in tile ? { razed_wreck_until: tile.razedWreckUntil ?? 0 } : {}),
          ...("razedWreck" in tile ? { razed_wreck: tile.razedWreck ?? "" } : {}),
          ...("campId" in tile ? { camp_id: tile.campId ?? "" } : {}),
          ...("visibilityState" in tile && tile.visibilityState ? { visibility_state: tile.visibilityState } : {}),
          ...(tile.ownershipClearOnly ? { ownership_clear_only: true } : {}),
          ...("yieldRate" in tile && tile.yieldRate ? { yield_rate_json: JSON.stringify(tile.yieldRate) } : {}),
          ...("combatJson" in tile && tile.combatJson ? { combat_json: tile.combatJson } : {})
        }))
      : [],
  ...(value.eventType === "TILE_DELTA_BATCH"
    ? {
        tile_delta_json: JSON.stringify(value.tileDeltas),
        tileDeltas: value.tileDeltas.map((tile: TileDeltaBatchTile) => ({
          x: tile.x,
          y: tile.y,
          ...(tile.terrain ? { terrain: tile.terrain } : {}),
          ...("resource" in tile ? { resource: tile.resource } : {}),
          ...(tile.prospectSignature ? { prospectSignature: tile.prospectSignature } : {}),
          ...(tile.dockId ? { dockId: tile.dockId } : {}),
          ...("ownerId" in tile ? { ownerId: tile.ownerId ?? null } : {}),
          ...("ownershipState" in tile ? { ownershipState: tile.ownershipState ?? null } : {}),
          ...("reachOwnerId" in tile ? { reachOwnerId: tile.reachOwnerId ?? null } : {}),
          ...("frontierDecayAt" in tile ? { frontierDecayAt: tile.frontierDecayAt ?? null } : {}),
          ...("frontierDecayKind" in tile ? { frontierDecayKind: tile.frontierDecayKind ?? null } : {}),
          ...("townJson" in tile ? { townJson: tile.townJson } : {}),
          ...(tile.townType ? { townType: tile.townType } : {}),
          ...(tile.townName ? { townName: tile.townName } : {}),
          ...(tile.townPopulationTier ? { townPopulationTier: tile.townPopulationTier } : {}),
          ...overlayCamelClearFields(tile),
          ...("breachShockUntil" in tile ? { breachShockUntil: tile.breachShockUntil ?? null } : {}),
          ...("captureHoldUntil" in tile ? { captureHoldUntil: tile.captureHoldUntil ?? null } : {}),
          ...("warScarLevel" in tile ? { warScarLevel: tile.warScarLevel ?? null } : {}),
          ...("warScarUntil" in tile ? { warScarUntil: tile.warScarUntil ?? null } : {}),
          ...("razedWreckUntil" in tile ? { razedWreckUntil: tile.razedWreckUntil ?? null } : {}),
          ...("razedWreck" in tile ? { razedWreck: tile.razedWreck ?? null } : {}),
          ...("campId" in tile ? { campId: tile.campId ?? null } : {}),
          ...("visibilityState" in tile && tile.visibilityState ? { visibilityState: tile.visibilityState } : {}),
          ...(tile.ownershipClearOnly ? { ownershipClearOnly: true } : {}),
          ...("yieldRate" in tile ? { yieldRate: tile.yieldRate } : {}),
          ...("combatJson" in tile && tile.combatJson ? { combatJson: tile.combatJson } : {})
        }))
      }
    : {})
});

// Shared serializer for both SubscribePlayer and FetchTileDetail tile arrays.
// Both are full-snapshot paths (no clear-signaling semantics) so all structure
// fields use truthy guards — absent means not present, never "was removed".
// TILE_DELTA_BATCH uses toProtoEvent with `?? ""` clear-signaling for removals;
// keep the two serializers separate.
export const toFullSnapshotProtoTile = (tile: {
  x: number; y: number;
  terrain?: string | undefined; resource?: string | undefined; dockId?: string | undefined;
  prospectSignature?: string | undefined;
  ownerId?: string | undefined; ownershipState?: string | undefined;
  reachOwnerId?: string | undefined;
  frontierDecayAt?: number | undefined; frontierDecayKind?: string | undefined;
  townJson?: string | undefined; townType?: string | undefined; townName?: string | undefined; townPopulationTier?: string | undefined;
  breachShockUntil?: number | undefined;
  captureHoldUntil?: number | undefined;
  warScarLevel?: number | undefined;
  warScarUntil?: number | undefined;
  razedWreckUntil?: number | undefined;
  razedWreck?: string | undefined;
  campId?: string | undefined;
  yieldRate?: unknown;
} & TileOverlayJsonFields) => ({
  x: tile.x,
  y: tile.y,
  ...(tile.terrain ? { terrain: tile.terrain } : {}),
  ...(tile.resource ? { resource: tile.resource } : {}),
  ...(tile.prospectSignature ? { prospect_signature: tile.prospectSignature } : {}),
  ...(tile.dockId ? { dock_id: tile.dockId } : {}),
  ...(tile.ownerId ? { owner_id: tile.ownerId } : {}),
  ...(tile.ownershipState ? { ownership_state: tile.ownershipState } : {}),
  ...(tile.reachOwnerId ? { reach_owner_id: tile.reachOwnerId } : {}),
  ...(typeof tile.frontierDecayAt === "number" ? { frontier_decay_at: tile.frontierDecayAt } : {}),
  ...(tile.frontierDecayKind ? { frontier_decay_kind: tile.frontierDecayKind } : {}),
  ...(tile.townJson ? { town_json: tile.townJson } : {}),
  ...(tile.townType ? { town_type: tile.townType } : {}),
  ...(tile.townName ? { town_name: tile.townName } : {}),
  ...(tile.townPopulationTier ? { town_population_tier: tile.townPopulationTier } : {}),
  ...overlaySnakeTruthyFields(tile),
  ...(typeof tile.breachShockUntil === "number" ? { breach_shock_until: tile.breachShockUntil } : {}),
  ...(typeof tile.captureHoldUntil === "number" ? { capture_hold_until: tile.captureHoldUntil } : {}),
  ...(typeof tile.warScarLevel === "number" ? { war_scar_level: tile.warScarLevel } : {}),
  ...(typeof tile.warScarUntil === "number" ? { war_scar_until: tile.warScarUntil } : {}),
  ...(typeof tile.razedWreckUntil === "number" ? { razed_wreck_until: tile.razedWreckUntil } : {}),
  ...(typeof tile.razedWreck === "string" ? { razed_wreck: tile.razedWreck } : {}),
  ...(typeof tile.campId === "string" ? { camp_id: tile.campId } : {}),
  ...(tile.yieldRate ? { yield_rate_json: JSON.stringify(tile.yieldRate) } : {})
});
