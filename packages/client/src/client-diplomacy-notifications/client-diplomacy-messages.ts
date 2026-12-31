// The ALLIANCE_* / TRUCE_* / DIPLOMACY_STANCE / DIPLOMACY_GIFT_RESULT socket messages, extracted out
// of client-network.ts (well over the repo's 500-line file-size gate and may
// not grow further -- see AGENTS.md's file-and-type-discipline rule).
import { ACCEPTED_ACTION_LABELS } from "../client-action-feedback/client-accepted-action-labels.js";
import { isEnvoyAcceptedRequest } from "../client-ai-envoy/client-ai-envoy-accepted.js";
import type { ClientState } from "../client-state/client-state.js";
import type { AllianceRequest, TruceRequest } from "../client-types.js";
import {
  receiveDiplomacyGiftResult,
  receiveDiplomacyStance,
  refreshDiplomacyTradeScreen,
  setDiplomacyOfferCooldowns,
  type DiplomacyGiftResult
} from "../client-diplomacy-trade/client-diplomacy-trade.js";
import type { DiplomacyStanceReply } from "../client-diplomacy-trade/client-diplomacy-trade-view.js";
import {
  applyAllianceUpdateMessage,
  applyTruceUpdateMessage,
  notifyIncomingAllianceRequest,
  notifyIncomingTruceRequest
} from "./client-diplomacy-notifications.js";
import { allianceOfferedLine, allianceOfferedTitle } from "../client-fealty/client-fealty.js";
import { showOfferSentMarker, type DealAnchorState } from "../client-action-markers/client-deal-marker.js";
import { recordedFealtyStanding } from "../client-fealty/client-fealty-recorded.js";
import { receiveAiEnvoyMessage } from "../client-ai-envoy/client-ai-envoy.js";

type DiplomacyMessageState = Pick<
  ClientState,
  | "me"
  | "notifiedIncomingDiplomacyRequestIds"
  | "notifiedDiplomacyIdsLoadedFor"
  | "allies"
  | "activeAllianceBreaks"
  | "recentAllianceBreaks"
  | "incomingAllianceRequests"
  | "outgoingAllianceRequests"
  | "activeTruces"
  | "truceBreaksThisSeason"
  | "incomingTruceRequests"
  | "outgoingTruceRequests"
> & Partial<Pick<ClientState, "allianceFealty">> & DealAnchorState;

export type DiplomacyMessageDeps = {
  pushFeed: (message: string, type: "alliance", severity: "info" | "success" | "warn" | "error") => void;
  showCaptureAlert: (title: string, detail: string, tone: "info" | "success" | "error" | "warn") => void;
  playerNameForOwner: (ownerId: string) => string | undefined;
};

/** Returns true when the message was a diplomacy message (the caller re-renders the HUD). */
export const handleDiplomacySocketMessage = (state: DiplomacyMessageState, msg: Record<string, unknown>, deps: DiplomacyMessageDeps): boolean => {
  const notifyDeps = { pushFeed: deps.pushFeed, showCaptureAlert: deps.showCaptureAlert };
  if (msg.type === "ALLIANCE_REQUEST_INCOMING") {
    const request = (msg.request as AllianceRequest | undefined) ?? undefined;
    if (request && !state.incomingAllianceRequests.some((existing) => existing.id === request.id)) {
      const fromName = msg.fromName as string | undefined;
      if (fromName) request.fromName = fromName;
      state.incomingAllianceRequests.push(request);
    }
    notifyIncomingAllianceRequest(state, request, notifyDeps);
    return true;
  }
  if (msg.type === "ALLIANCE_REQUESTED") {
    const request = msg.request as AllianceRequest | undefined;
    if (request && !state.outgoingAllianceRequests.some((existing) => existing.id === request.id)) {
      state.outgoingAllianceRequests.push(request);
    }
    const targetName = (msg.targetName as string | undefined) ?? request?.toName ?? (request ? deps.playerNameForOwner(request.toPlayerId) : undefined);
    if (isEnvoyAcceptedRequest("fealty", request)) {
      // The House can still refuse it; its own answer follows as an ALLIANCE_UPDATE.
      const sent = `Oath sent to ${targetName ?? "them"}`;
      deps.pushFeed(`${sent}.`, "alliance", "info");
      showOfferSentMarker(state, state.me, request?.toPlayerId, sent, undefined);
      return true;
    }
    // Worded as the gateway recorded the offer, so it matches the Sent row (client-fealty-recorded.ts).
    const standing = request ? recordedFealtyStanding(request.fealty, state.me, request.toPlayerId) : undefined;
    deps.pushFeed(allianceOfferedLine(standing, targetName), "alliance", "success");
    showOfferSentMarker(state, state.me, request?.toPlayerId, allianceOfferedTitle(standing), targetName);
    return true;
  }
  if (msg.type === "ALLIANCE_UPDATE") {
    applyAllianceUpdateMessage(state, msg, notifyDeps);
    return true;
  }
  if (msg.type === "TRUCE_REQUEST_INCOMING") {
    const request = (msg.request as TruceRequest | undefined) ?? undefined;
    if (request) {
      const fromName = msg.fromName as string | undefined;
      if (fromName) request.fromName = fromName;
      state.incomingTruceRequests = [...state.incomingTruceRequests.filter((entry) => entry.id !== request.id), request];
    }
    notifyIncomingTruceRequest(state, request, notifyDeps);
    return true;
  }
  if (msg.type === "TRUCE_REQUESTED") {
    const request = msg.request as TruceRequest | undefined;
    const targetName = (msg.targetName as string | undefined) ?? request?.toName ?? (request ? deps.playerNameForOwner(request.toPlayerId) : undefined);
    if (isEnvoyAcceptedRequest("truce", request)) {
      // Not "accepted": the House still weighs it and can refuse. Its own answer follows as a TRUCE_UPDATE.
      const sent = `Truce answer sent to ${targetName ?? "them"}`;
      deps.pushFeed(`${sent}.`, "alliance", "info");
      showOfferSentMarker(state, state.me, request?.toPlayerId, sent, undefined);
      return true;
    }
    deps.pushFeed(`Truce offered${targetName ? ` to ${targetName}` : ""}.`, "alliance", "success");
    // The feed is admin-only: the map shows the offer went out (a human may not answer for hours).
    showOfferSentMarker(state, state.me, request?.toPlayerId, ACCEPTED_ACTION_LABELS.TRUCE_OFFER, targetName);
    return true;
  }
  if (msg.type === "TRUCE_UPDATE") {
    applyTruceUpdateMessage(state, msg, notifyDeps);
    setDiplomacyOfferCooldowns(msg.offerCooldowns);
    refreshDiplomacyTradeScreen();
    return true;
  }
  // An accept refused because the proposer took the offer back: drop it from the bar and the lists now,
  // not on the next update (playtest run 5: Accept stayed live). Returns false so the error still shows.
  if (msg.type === "ERROR" && msg.code === "DIPLOMACY_OFFER_WITHDRAWN" && typeof msg.requestId === "string") {
    const gone = msg.requestId;
    state.incomingTruceRequests = state.incomingTruceRequests.filter((request) => request.id !== gone);
    state.incomingAllianceRequests = state.incomingAllianceRequests.filter((request) => request.id !== gone);
    return false;
  }
  if (receiveAiEnvoyMessage(msg)) return true;
  if (msg.type === "DIPLOMACY_STANCE") {
    receiveDiplomacyStance(msg as unknown as DiplomacyStanceReply);
    return true;
  }
  if (msg.type === "DIPLOMACY_GIFT_RESULT") {
    const result = msg as unknown as DiplomacyGiftResult;
    if (typeof result.message === "string") deps.pushFeed(result.message, "alliance", result.ok ? "success" : "warn");
    receiveDiplomacyGiftResult(result);
    return true;
  }
  return false;
};
