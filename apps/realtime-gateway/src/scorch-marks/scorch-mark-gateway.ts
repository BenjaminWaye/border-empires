import type { SimulationClientEvent } from "../sim-client/sim-client.js";
import { preSerializeBroadcast } from "../broadcast-payload/broadcast-payload.js";
import { isSeasonRolloverEvent } from "../season-rollover-resync/season-rollover-resync.js";
import { InMemoryScorchMarkStore, readScorchMarksAnnouncement, type ScorchMarkStore, type ScorchMarkStoreOptions } from "./scorch-mark-store.js";

export type ScorchMarkGatewayIntegration = {
  readonly store: ScorchMarkStore;
  /**
   * Call for every simulation event before broadcast relaying. A SCORCH_MARKS
   * broadcast is stored and fanned out to every socket (returns true: the
   * caller must not route it further). A season rollover clears the store and
   * returns false so the normal rollover handling still runs.
   */
  readonly handleSimulationEvent: (event: SimulationClientEvent, fanOutToAll: (payload: unknown) => void) => boolean;
};

export type ScorchMarkGatewayOptions = {
  sqlitePath?: string;
  applySchema?: boolean;
  onPersistError?: (error: unknown) => void;
  onEvicted?: (count: number) => void;
};

export const createScorchMarkStore = async (options: ScorchMarkGatewayOptions & Pick<ScorchMarkStoreOptions, "now"> = {}): Promise<ScorchMarkStore> => {
  const storeOptions: ScorchMarkStoreOptions = { ...(options.now ? { now: options.now } : {}), ...(options.onEvicted ? { onEvicted: options.onEvicted } : {}) };
  if (!options.sqlitePath) return new InMemoryScorchMarkStore(storeOptions);
  const [{ SqliteScorchMarkStore }, { openSqliteDatabase }] = await Promise.all([import("./sqlite-scorch-mark-store.js"), import("../sqlite-db.js")]);
  const store = new SqliteScorchMarkStore(openSqliteDatabase(options.sqlitePath), storeOptions);
  if (options.applySchema) await store.applySchema();
  return store;
};

export const createScorchMarkGatewayIntegration = async (options: ScorchMarkGatewayOptions = {}): Promise<ScorchMarkGatewayIntegration> => {
  const store = await createScorchMarkStore(options);
  const onPersistError = options.onPersistError ?? (() => {});
  return {
    store,
    handleSimulationEvent: (event, fanOutToAll) => {
      if (isSeasonRolloverEvent(event)) {
        void store.clear().catch(onPersistError);
        return false;
      }
      if (event.eventType !== "PLAYER_MESSAGE" || event.playerId !== "__broadcast__") return false;
      const announcement = readScorchMarksAnnouncement(event.payload);
      if (!announcement) return false;
      void store.insert(announcement.marks).catch(onPersistError);
      fanOutToAll(preSerializeBroadcast({ type: event.payload.type, burnId: announcement.burnId, marks: announcement.marks }));
      return true;
    }
  };
};
