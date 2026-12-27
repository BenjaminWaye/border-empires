// The first-contact card (shared ai-envoy.ts): wiring and the gateway's
// replies. Sightings are noted by the tile sync (client-gateway-sync.ts), asked
// about one at a time (client-ai-envoy-contact.ts) and shown as a card
// (client-ai-envoy-card.ts).
import { HOUSES_SAW_YOU_MESSAGE_TYPE, type AiEnvoyPayload } from "@border-empires/shared";


import { centerCameraOnDiscoveryTarget } from "../client-discovery-tips/client-discovery-tip-overlay.js";
import { diplomacyTradeDepsFor, openDiplomacyTradeScreen } from "../client-diplomacy-trade/client-diplomacy-trade.js";
import { rewriteGatewaySupportsMessageType } from "../client-gateway-capabilities/client-gateway-capabilities.js";
import { requestHouseThreadOpen } from "../client-house-threads/client-house-thread-runtime.js";
import type { ClientState } from "../client-state/client-state.js";
import { openDiplomacyForPlayer } from "../client-tile-action-diplomacy/client-tile-action-diplomacy.js";
import { queueAiEnvoyCard, setAiEnvoyCardDeps } from "./client-ai-envoy-card.js";
import { aiEnvoyReplyReceived, aiEnvoySeedAnswered, noteSeenByHouses, setAiEnvoyRequestSender } from "./client-ai-envoy-contact.js";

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

/** AI_ENVOY / AI_ENVOY_NONE / AI_ENVOY_SEED_DONE from the gateway; false for any other message. */
export const receiveAiEnvoyMessage = (msg: Record<string, unknown>): boolean => {
  if (msg.type === "AI_ENVOY_SEED_DONE") {
    aiEnvoySeedAnswered();
    return true;
  }
  if (msg.type === "AI_ENVOY_NONE") {
    if (typeof msg.targetPlayerId === "string") aiEnvoyReplyReceived(msg.targetPlayerId);
    return true;
  }
  if (msg.type !== "AI_ENVOY") return false;
  if (typeof msg.targetPlayerId === "string") aiEnvoyReplyReceived(msg.targetPlayerId);
  if (isEnvoyPayload(msg)) queueAiEnvoyCard(msg);
  return true;
};

type AiEnvoyInstallDeps = {
  state: ClientState;
  sendGameMessage: (payload: unknown, message?: string) => boolean;
  renderHud: () => void;
};

export const installAiEnvoy = ({ state, sendGameMessage, renderHud }: AiEnvoyInstallDeps): void => {
  // Background requests: only when the session is live and the gateway knows the message, so none ever raises a sign-in or "unavailable" notice.
  setAiEnvoyRequestSender((payload) =>
    state.authSessionReady && state.connection === "initialized" && rewriteGatewaySupportsMessageType(state, payload.type) && sendGameMessage(payload));
  setAiEnvoyCardDeps({
    state,
    sendGameMessage,
    openDeal: (envoy, kind) =>
      openDiplomacyTradeScreen({ targetName: envoy.houseName, targetPlayerId: envoy.targetPlayerId, kind, durationHours: 12 }, diplomacyTradeDepsFor(state, sendGameMessage)),
    // The House's deal in Diplomacy, opened on its Messages tab (client-house-threads).
    writeTo: (house) => {
      requestHouseThreadOpen(house.targetPlayerId);
      openDiplomacyForPlayer(state, house.targetPlayerId);
      renderHud();
    },
    showOnMap: (x, y) => centerCameraOnDiscoveryTarget({ x, y })
  });
};
