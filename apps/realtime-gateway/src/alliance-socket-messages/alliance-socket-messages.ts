import type { ClientMessage } from "@border-empires/shared";
import { offerNoteError, offerOptionsFor } from "../diplomacy-offer-options/diplomacy-offer-options.js";
import {
  readIncomingAllianceBreakAlert,
  readIncomingAllianceRequestAlert,
  type EmailAlertOutcome
} from "../email-alerts/email-alerts.js";
import { extractAllianceRequestFromPayloads } from "../seeded-ai-diplomacy-responder/seeded-ai-diplomacy-responder.js";
import type { SocialAllianceRequest } from "../social-state/social-state.js";
import type { SocialOfferOptions } from "../social-state/social-state-types.js";

type SocialAllianceActionResult =
  | { ok: true; notifyPlayerIds: string[]; payloadsByPlayerId: Map<string, unknown[]> }
  | { ok: false; code: string; message: string; requestId?: string };

export type AllianceSocketMessageDeps = {
  requestAlliance: (fromPlayerId: string, targetPlayerName: string, options?: SocialOfferOptions) => SocialAllianceActionResult;
  /** Async when the offer carries terms the simulation must pay out first. */
  acceptAlliance: (playerId: string, requestId: string, announcements?: Partial<Record<string, string>>, confirmedResourceSupply?: boolean) => SocialAllianceActionResult | Promise<SocialAllianceActionResult>;
  rejectAlliance: (playerId: string, requestId: string) => SocialAllianceActionResult;
  cancelAlliance: (playerId: string, requestId: string) => SocialAllianceActionResult;
  breakAlliance: (playerId: string, targetPlayerId: string) => SocialAllianceActionResult;
  sendJson: (socket: import("ws").WebSocket, payload: unknown) => void;
  fanoutPlayerPayloads: (payloadsByPlayerId: Map<string, unknown[]>) => void;
  syncAllianceToSimulation: (input: { playerId: string; targetPlayerId: string; allied: boolean }) => Promise<boolean>;
  maybeAutoRespondToSeededAiAlliance: (request: SocialAllianceRequest | undefined) => Promise<void>;
  sendGameplayEmailAlert: (
    kind: "alliance_request" | "alliance_break",
    recipientPlayerId: string,
    send: () => Promise<EmailAlertOutcome>
  ) => void;
  sendAllianceRequestAlert: (input: { recipientPlayerId: string; senderName: string }) => Promise<EmailAlertOutcome>;
  sendAllianceBreakAlert: (input: { recipientPlayerId: string; senderName: string }) => Promise<EmailAlertOutcome>;
  // Player-funnel hook (player-funnel-tracker.ts): fired for a successful
  // REQUEST or ACCEPT with the other player's id.
  onDiplomacyInteraction?: (playerId: string, targetPlayerId: string | undefined) => void;
};

const sendError = (
  deps: AllianceSocketMessageDeps,
  socket: import("ws").WebSocket,
  result: Extract<SocialAllianceActionResult, { ok: false }>
): void => deps.sendJson(socket, { type: "ERROR", code: result.code, message: result.message, ...(result.requestId ? { requestId: result.requestId } : {}) });

/**
 * Handles the ALLIANCE_* client message ladder (REQUEST/ACCEPT/REJECT/CANCEL/BREAK).
 * Returns true if the message was an alliance message (handled or rejected), so the
 * caller can `if (await handleAllianceSocketMessage(...)) return;` instead of
 * repeating the same five near-identical socialState/fanout blocks inline.
 * REQUEST and BREAK additionally email the other player (when they have a bound
 * address) so they don't have to be online to learn about it — see
 * email-alerts.ts for the send/throttle logic.
 */
export const handleAllianceSocketMessage = async (
  deps: AllianceSocketMessageDeps,
  message: ClientMessage,
  playerId: string,
  socket: import("ws").WebSocket
): Promise<boolean> => {
  if (message.type === "ALLIANCE_REQUEST") {
    const refused = offerNoteError(message);
    if (refused) { sendError(deps, socket, refused); return true; }
    const result = deps.requestAlliance(playerId, message.targetPlayerName, offerOptionsFor(message));
    if (!result.ok) { sendError(deps, socket, result); return true; }
    deps.onDiplomacyInteraction?.(playerId, result.notifyPlayerIds.find((id) => id !== playerId));
    const alert = readIncomingAllianceRequestAlert(result.payloadsByPlayerId);
    if (alert) {
      deps.sendGameplayEmailAlert("alliance_request", alert.recipientPlayerId, () =>
        deps.sendAllianceRequestAlert({ recipientPlayerId: alert.recipientPlayerId, senderName: alert.senderName })
      );
    }
    deps.fanoutPlayerPayloads(result.payloadsByPlayerId);
    await deps.maybeAutoRespondToSeededAiAlliance(extractAllianceRequestFromPayloads(result.payloadsByPlayerId, playerId));
    return true;
  }
  if (message.type === "ALLIANCE_ACCEPT") {
    const result = await deps.acceptAlliance(playerId, message.requestId, undefined, message.confirmedResourceSupply === true);
    if (!result.ok) { sendError(deps, socket, result); return true; }
    deps.onDiplomacyInteraction?.(playerId, result.notifyPlayerIds.find((id) => id !== playerId));
    const allyPlayerId = result.notifyPlayerIds.find((id) => id !== playerId);
    if (allyPlayerId) void deps.syncAllianceToSimulation({ playerId, targetPlayerId: allyPlayerId, allied: true });
    deps.fanoutPlayerPayloads(result.payloadsByPlayerId);
    return true;
  }
  if (message.type === "ALLIANCE_REJECT") {
    const result = deps.rejectAlliance(playerId, message.requestId);
    if (!result.ok) { sendError(deps, socket, result); return true; }
    deps.fanoutPlayerPayloads(result.payloadsByPlayerId);
    return true;
  }
  if (message.type === "ALLIANCE_CANCEL") {
    const result = deps.cancelAlliance(playerId, message.requestId);
    if (!result.ok) { sendError(deps, socket, result); return true; }
    deps.fanoutPlayerPayloads(result.payloadsByPlayerId);
    return true;
  }
  if (message.type === "ALLIANCE_BREAK") {
    const result = deps.breakAlliance(playerId, message.targetPlayerId);
    if (!result.ok) { sendError(deps, socket, result); return true; }
    const breakAlert = readIncomingAllianceBreakAlert(result.payloadsByPlayerId);
    if (breakAlert) {
      deps.sendGameplayEmailAlert("alliance_break", breakAlert.recipientPlayerId, () =>
        deps.sendAllianceBreakAlert({ recipientPlayerId: breakAlert.recipientPlayerId, senderName: breakAlert.senderName })
      );
    }
    deps.fanoutPlayerPayloads(result.payloadsByPlayerId);
    return true;
  }
  return false;
};
