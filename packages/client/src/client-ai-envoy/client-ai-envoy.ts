// The first-contact card (shared ai-envoy.ts): wiring and the gateway's
// replies. Sightings are noted by the tile sync (client-gateway-sync.ts), asked
// about one at a time (client-ai-envoy-contact.ts) and shown as a card
// (client-ai-envoy-card.ts).
import { busyOnMap } from "../client-house-charges/client-house-charges-bubble-cover.js";
import { mapSheetOpen } from "../client-notice-gate/client-notice-gate.js";
import { HOUSES_SAW_YOU_MESSAGE_TYPE, type AiEnvoyPayload } from "@border-empires/shared";


import { hydrateMetPlayersFromServer } from "../client-alliance/client-met-players.js";
import { centerCameraOnDiscoveryTarget } from "../client-discovery-tips/client-discovery-tip-overlay.js";
import { diplomacyTradeDepsFor, openDiplomacyTradeScreen } from "../client-diplomacy-trade/client-diplomacy-trade.js";
import { rewriteGatewaySupportsMessageType } from "../client-gateway-capabilities/client-gateway-capabilities.js";
import { requestHouseThreadOpen } from "../client-house-threads/client-house-thread-runtime.js";
import { hideTileActionMenu } from "../client-selected-actions/client-selected-actions.js";
import type { ClientState } from "../client-state/client-state.js";
import { openDiplomacyForPlayer } from "../client-tile-action-diplomacy/client-tile-action-diplomacy.js";
import { fightResultShowing } from "../client-action-markers/client-action-markers.js";
import { commissionableManifestCost, ownedWithPending } from "../client-hud-v2/client-hud-v2-manifest.js";
import { queueAiEnvoyCard, setAiEnvoyCardDeps } from "./client-ai-envoy-card.js";
import { firstLookRound } from "./client-first-look.js";
import { aiEnvoyReplyReceived, aiEnvoySeedAnswered, noteHouseDirections, noteSeenByHouses, setAiEnvoyRequestSender } from "./client-ai-envoy-contact.js";

/** The game state, from installAiEnvoy. */
let state: ClientState | undefined;

const isEnvoyPayload = (msg: Record<string, unknown>): msg is Record<string, unknown> & AiEnvoyPayload => {
  const anchor = msg.anchor as { x?: unknown; y?: unknown } | undefined;
  if (typeof msg.targetPlayerId !== "string" || typeof msg.houseName !== "string") return false;
  // No anchor: that House saw the player first, so the card names no place.
  if (anchor !== undefined && (typeof anchor.x !== "number" || typeof anchor.y !== "number")) return false;
  if (msg.kind === "HOUSE") return typeof msg.title === "string";
  const noble = msg.noble as { name?: unknown; title?: unknown } | undefined;
  return msg.kind === "AI" && typeof msg.temperament === "string" && (msg.voice === "DEMAND" || msg.voice === "TRUCE" || msg.voice === "TRADE") &&
    typeof noble?.name === "string" && typeof noble.title === "string";
};

/** HOUSES_SAW_YOU, and the gateway's AI_ENVOY / AI_ENVOY_NONE / AI_ENVOY_SEED_DONE; false for any other message. */
export const receiveAiEnvoyMessage = (msg: Record<string, unknown>): boolean => {
  if (msg.type === HOUSES_SAW_YOU_MESSAGE_TYPE) {
    noteHouseDirections(msg.directions);
    if (state && Array.isArray(msg.houseIds)) noteSeenByHouses(msg.houseIds.filter((id): id is string => typeof id === "string"), state.me, state.allies);
    return true;
  }
  if (msg.type === "AI_ENVOY_SEED_DONE") {
    aiEnvoySeedAnswered();
    return true;
  }
  if (msg.type === "AI_ENVOY_NONE") {
    if (typeof msg.targetPlayerId === "string") aiEnvoyReplyReceived(msg.targetPlayerId);
    return true;
  }
  if (msg.type !== "AI_ENVOY") return false;
  if (typeof msg.targetPlayerId === "string") aiEnvoyReplyReceived(msg.targetPlayerId, msg.anchor === undefined);
  if (isEnvoyPayload(msg)) {
    // Met by its card, even with none of its land in sight.
    if (state) hydrateMetPlayersFromServer(state, [msg.targetPlayerId], state.bridgeDebugSeasonId);
    queueAiEnvoyCard(msg);
  }
  return true;
};

type AiEnvoyInstallDeps = {
  state: ClientState;
  sendGameMessage: (payload: unknown, message?: string) => boolean;
  renderHud: () => void;
};

export const installAiEnvoy = ({ state: gameState, sendGameMessage, renderHud }: AiEnvoyInstallDeps): void => {
  state = gameState;
  // Background requests: only when the session is live and the gateway knows the message, so none ever raises a sign-in or "unavailable" notice.
  setAiEnvoyRequestSender((payload) =>
    gameState.authSessionReady && gameState.connection === "initialized" && rewriteGatewaySupportsMessageType(gameState, payload.type) && sendGameMessage(payload));
  setAiEnvoyCardDeps({
    state: gameState,
    sendGameMessage,
    nextManifestCost: () => commissionableManifestCost(gameState.techCatalog, ownedWithPending(gameState.techIds, gameState.pendingTechUnlockId), new Set(gameState.techChoices)),
    openDeal: (envoy, kind) =>
      openDiplomacyTradeScreen({ targetName: envoy.houseName, targetPlayerId: envoy.targetPlayerId, kind, durationHours: 12 }, diplomacyTradeDepsFor(gameState, sendGameMessage)),
    // The House's deal in Diplomacy, opened on its Messages tab (client-house-threads).
    writeTo: (house) => {
      requestHouseThreadOpen(house.targetPlayerId);
      openDiplomacyForPlayer(gameState, house.targetPlayerId);
      renderHud();
    },
    // Also while a tile's sheet or a placement is open: an introduction took the taps meant for it (playtest 2026-12-30).
    // Nor over "Your empire fell": the House that took it all wrote "War is terribly expensive" (playtest 2026-12-31).
    busy: () => gameState.houseLandless === true || firstLookRound(gameState, Date.now()) || busyOnMap(gameState, Date.now()) || mapSheetOpen(document) || fightResultShowing(Date.now()),
    showOnMap: (x, y) => {
      // An open tile sheet covered the very place this shows (fast playtest run 6, pt-explorer).
      const sheet = document.getElementById("tile-action-menu");
      if (sheet) hideTileActionMenu(gameState, sheet);
      gameState.selected = undefined;
      centerCameraOnDiscoveryTarget({ x, y });
      renderHud();
    }
  });
};
