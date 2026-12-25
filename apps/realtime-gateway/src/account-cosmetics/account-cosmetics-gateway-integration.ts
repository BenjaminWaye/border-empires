import { defaultHouseCrestFor, isSeasonalAiPlayerId } from "@border-empires/shared";

import { createWaystationCosmeticDropper, type WaystationCosmeticDropper } from "../waystation-cosmetic-drop/waystation-cosmetic-drop.js";
import { createAccountCosmeticsService, type AccountCosmeticsService } from "./account-cosmetics-service.js";
import { createAccountCosmeticsStore } from "./account-cosmetics-store-factory.js";

export type AccountCosmeticsGatewayIntegration = AccountCosmeticsService & {
  /** Waystation cosmetic drops: call with each player's TILE_DELTA_BATCH tiles. */
  waystationDrops: WaystationCosmeticDropper;
};

/** AI Houses never get a waystation cosmetic: the seeded AIs, "ai-<n>" and barbarians. */
export const isAiHouseForCosmetics = (aiPlayerIds: ReadonlySet<string>, playerId: string): boolean =>
  aiPlayerIds.has(playerId) || isSeasonalAiPlayerId(playerId) || playerId.startsWith("ai-") || playerId.startsWith("barbarian");

// One factory so gateway-app.ts (over the file-line limit and not allowed to
// grow) needs a single call to get the store, the service and the looks that
// were already chosen before this boot, with every AI House given a crest.
export const createAccountCosmeticsGatewayIntegration = async <Socket>(
  storeOptions: { sqlitePath?: string; applySchema?: boolean },
  deps: {
    preSerializeBroadcast: (payload: unknown) => unknown;
    allSockets: () => Iterable<Socket>;
    socketsForPlayer: (playerId: string) => Iterable<Socket>;
    queueOrSendSessionPayload: (socket: Socket, payload: unknown) => void;
    log?: (message: string, detail: Record<string, unknown>) => void;
    getCurrentSeasonId?: () => Promise<string | undefined>;
    /** AI Houses: each one without a crest gets its default one at boot. */
    aiPlayerIds?: Iterable<string>;
  }
): Promise<AccountCosmeticsGatewayIntegration> => {
  const store = await createAccountCosmeticsStore(storeOptions);
  const service = createAccountCosmeticsService({
    store,
    broadcastToAll: (payload) => {
      // Serialised once and shared by every recipient.
      const serialized = deps.preSerializeBroadcast(payload);
      for (const socket of deps.allSockets()) deps.queueOrSendSessionPayload(socket, serialized);
    },
    sendToPlayer: (playerId, payload) => {
      for (const socket of deps.socketsForPlayer(playerId)) deps.queueOrSendSessionPayload(socket, payload);
    },
    ...(deps.log ? { log: deps.log } : {}),
    ...(deps.getCurrentSeasonId ? { getCurrentSeasonId: deps.getCurrentSeasonId } : {})
  });
  await service.hydrate();
  const aiPlayerIds = new Set(deps.aiPlayerIds ?? []);
  for (const playerId of aiPlayerIds) await service.assignDefaultCrest(playerId, defaultHouseCrestFor(playerId));
  const waystationDrops = createWaystationCosmeticDropper({
    listGrants: (playerId) => store.listGrants(playerId),
    grant: (playerId, cosmeticId, grantRef) => service.grant(playerId, cosmeticId, grantRef),
    getCurrentSeasonId: async () => (await deps.getCurrentSeasonId?.()) ?? undefined,
    isAiPlayer: (playerId) => isAiHouseForCosmetics(aiPlayerIds, playerId),
    sendToPlayer: (playerId, payload) => {
      for (const socket of deps.socketsForPlayer(playerId)) deps.queueOrSendSessionPayload(socket, payload);
    },
    ...(deps.log ? { log: deps.log } : {})
  });
  return { ...service, waystationDrops };
};
