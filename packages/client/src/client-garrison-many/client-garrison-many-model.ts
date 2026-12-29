import { DEV_QUEUE_TOTAL_CAP, OUT_OF_REACH_LABEL, SETTLE_COST, garrisonBlockedByReach, garrisonExemptionTile } from "@border-empires/shared";
import { hasQueuedSettlementForTile } from "../client-development-queue/client-development-queue.js";
import { authoritativeIsInReach } from "../client-reach-authoritative/client-reach-authoritative.js";
import { rivalReachGarrisonReason } from "../client-reach-incursion/client-reach-incursion.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

// Explicit UI bound: never retain a region-sized selection or persist it.
export const GARRISON_MANY_LIMIT = DEV_QUEUE_TOTAL_CAP;
export type GarrisonManyState = { active: boolean; keys: string[]; invalidKeys: string[] };
export const createGarrisonManyState = (): GarrisonManyState => ({ active: false, keys: [], invalidKeys: [] });
// The batch overlay owns selection while active; preserve the ordinary
// selection for restoration without drawing a ghost outline on a removed tile.
export const singleTileSelectionForMap = (state: Pick<ClientState, "selected" | "garrisonMany">): ClientState["selected"] =>
  state.garrisonMany.active ? undefined : state.selected;

export const garrisonTileReason = (state: ClientState, tile: Tile | undefined): string => {
  if (!tile || tile.fogged) return "Tile is not visible";
  if (tile.terrain !== "LAND" || tile.ownerId !== state.me) return "Not your land";
  if (tile.ownershipState !== "FRONTIER") return "Already garrisoned";
  const key = `${tile.x},${tile.y}`;
  if (state.settleProgressByTile.has(key)) return "Garrison already in progress";
  if (hasQueuedSettlementForTile(state.developmentQueue, key)) return "Garrison already queued";
  if (state.capture?.target.x === tile.x && state.capture.target.y === tile.y ||
      state.actionInFlight && state.actionTargetKey === key ||
      (state.frontierSyncWaitUntilByTarget.get(key) ?? 0) > Date.now()) return "Waiting for combat or tile sync";
  if (garrisonBlockedByReach(garrisonExemptionTile(state.tiles, tile), authoritativeIsInReach(state, (x, y) => `${x},${y}`)(tile.x, tile.y))) return rivalReachGarrisonReason(tile, state.me, state.playerNames) ?? OUT_OF_REACH_LABEL;
  return "";
};

export type GarrisonManyPlan = {
  tiles: Tile[];
  excluded: { key: string; reason: string }[];
  manpower: number;
  coin: number;
  blocked: string;
};

export const buildGarrisonManyPlan = (state: ClientState): GarrisonManyPlan => {
  const tiles: Tile[] = [];
  const excluded: GarrisonManyPlan["excluded"] = [];
  for (const key of state.garrisonMany.keys) {
    const tile = state.tiles.get(key);
    const reason = garrisonTileReason(state, tile);
    if (reason || !tile) excluded.push({ key, reason });
    else tiles.push(tile);
  }
  const queuedSettlements = state.developmentQueue.filter((entry) => entry.kind === "SETTLE").length;
  const manpower = state.garrisonMany.keys.length * state.settleManpowerCost;
  const coin = state.garrisonMany.keys.length * SETTLE_COST;
  const reservedManpower = queuedSettlements * state.settleManpowerCost;
  let blocked = "";
  if (!state.authSessionReady) blocked = "Waiting for connection";
  else if (!state.garrisonMany.keys.length) blocked = "Tap your frontier tiles inside your reach";
  else if (excluded.length) blocked = `${excluded.length === 1 ? "A selected tile is" : `${excluded.length} selected tiles are`} no longer available. Deselect the orange ${excluded.length === 1 ? "tile" : "tiles"}.`;
  else if (tiles.length + state.developmentQueue.length > DEV_QUEUE_TOTAL_CAP) blocked = `Queue has room for ${Math.max(0, DEV_QUEUE_TOTAL_CAP - state.developmentQueue.length)} more tiles`;
  else if (state.manpower < manpower + reservedManpower) blocked = `Need ${manpower + reservedManpower} manpower including existing queued garrisons; ${Math.floor(state.manpower)} available`;
  else if (state.gold < coin + queuedSettlements * SETTLE_COST) blocked = "Not enough coin including existing queued garrisons";
  return { tiles, excluded, manpower, coin, blocked };
};
