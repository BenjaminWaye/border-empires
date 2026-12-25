import { anonymizedEmpireNameForId } from "@border-empires/shared";
import { preSerializeBroadcast } from "../broadcast-payload/broadcast-payload.js";
import type { SimulationClientEvent } from "../sim-client/sim-client.js";
import { createSovereignSiegeEngineStrikeStore } from "../sovereign-siege-engine-strike-store-factory/sovereign-siege-engine-strike-store-factory.js";
import { readSovereignSiegeEngineStrikeAnnouncement, type SovereignSiegeEngineStrikeStore } from "../sovereign-siege-engine-strike-store/sovereign-siege-engine-strike-store.js";

export type SovereignSiegeEngineStrikeGatewayIntegration = {
  store: SovereignSiegeEngineStrikeStore;
  // Handles a single __broadcast__ SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT
  // PLAYER_MESSAGE event: persists it (12h history) and fans the
  // pre-serialized payload out via the caller-supplied sender. Pulled out of
  // gateway-app.ts (already over this repo's 500-line file-size gate) so the
  // call site there is a single statement.
  handleBroadcastEvent: (payload: Record<string, unknown>, fanOut: (payload: unknown) => void, onPersistError: (error: unknown) => void) => void;
  /** handleBroadcastEvent for any simulation event: true when it was a strike announcement and has been handled. */
  handleSimulationEvent: (event: SimulationClientEvent, fanOut: (payload: unknown) => void, onPersistError: (error: unknown) => void) => boolean;
};

type StrikeNames = { casterId?: unknown; casterName?: unknown; targetOwnerId?: unknown; targetOwnerName?: unknown };

/**
 * The announcement with the names players know each other by. The simulation
 * falls back to the raw player id for anyone it has no name for (display names
 * live in the gateway), and that id reached the popup and the history.
 * `nameOf` may answer with the id too; the same anonymous "Empire XXXXXX" the
 * leaderboard shows is used then, never the id.
 */
export const withDisplayNames = <T extends StrikeNames>(payload: T, nameOf: (playerId: string) => string): T => {
  const named: T & StrikeNames = { ...payload };
  for (const [idKey, nameKey] of [["casterId", "casterName"], ["targetOwnerId", "targetOwnerName"]] as const) {
    const id = payload[idKey];
    if (typeof id !== "string" || !id) continue;
    const known = [nameOf(id), payload[nameKey]].find((name) => typeof name === "string" && name !== "" && name !== id);
    named[nameKey] = known ?? anonymizedEmpireNameForId(id);
  }
  return named;
};

export const createSovereignSiegeEngineStrikeGatewayIntegration = async (
  factoryOptions: { sqlitePath?: string; applySchema?: boolean },
  nameOf: (playerId: string) => string
): Promise<SovereignSiegeEngineStrikeGatewayIntegration> => {
  const stored = await createSovereignSiegeEngineStrikeStore(factoryOptions);
  const store: SovereignSiegeEngineStrikeStore = {
    insert: (record) => stored.insert(record),
    // Named again on the way out: strikes logged before names were resolved hold raw ids.
    listSince: async (sinceMs) => (await stored.listSince(sinceMs)).map((record) => withDisplayNames(record, nameOf))
  };
  const handleBroadcastEvent: SovereignSiegeEngineStrikeGatewayIntegration["handleBroadcastEvent"] = (rawPayload, fanOut, onPersistError) => {
    const payload = withDisplayNames(rawPayload, nameOf);
    const strike = readSovereignSiegeEngineStrikeAnnouncement(payload);
    if (strike) void store.insert(strike).catch(onPersistError);
    fanOut(preSerializeBroadcast(payload));
  };
  return {
    store,
    handleBroadcastEvent,
    handleSimulationEvent: (event, fanOut, onPersistError) => {
      if (event.playerId !== "__broadcast__" || event.eventType !== "PLAYER_MESSAGE" || event.messageType !== "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT") return false;
      handleBroadcastEvent(event.payload, fanOut, onPersistError);
      return true;
    }
  };
};
