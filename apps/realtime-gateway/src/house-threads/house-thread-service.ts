import {
  HOUSE_MESSAGE_DEPARTED_REASON,
  HOUSE_MESSAGE_GUEST_REASON,
  HOUSE_MESSAGE_GUEST_RECIPIENT_REASON,
  HOUSE_MESSAGE_RATE_LIMIT_PER_MINUTE,
  cleanHouseMessage,
  houseMessageRefusal,
  isAiHouseId,
  isDepartedHouseId,
  type ClientMessage
} from "@border-empires/shared";
import type { WebSocket } from "ws";

import { CommandRateLimiter } from "../command-rate-limiter/command-rate-limiter.js";
import { aiHouseReplyDiagnostics, createAiHouseReplies, type AiHouseRepliesDeps } from "./ai-house-replies.js";
import { createHouseActivitySource, type LastSeenRow } from "./house-thread-activity.js";
import { houseThreadOfferDiagnostics } from "./house-thread-offers.js";
import { houseThreadDiagnostics, type HouseThreadStore } from "./house-thread-store.js";

// HOUSE_THREAD_* socket messages (house-thread-messages.ts in shared): open a thread, send a message, mark a
// thread read, and the Diplomacy screen's summary (unread counts and "active recently"). Any House can message any
// House, AI Houses included (they now and then answer: ai-house-replies.ts). Guests are locked out of diplomacy, so
// they can read but not send, and can't be messaged. A House whose account was deleted keeps its thread read-only.
// Sending is rate limited per House with the gateway's token bucket (command-rate-limiter.ts).

/** Every 10 minutes the store's size and eviction totals are logged (state-and-persistence-discipline.md). */
const STATS_INTERVAL_MS = 10 * 60_000;

export type HouseThreadServiceDeps = {
  store: HouseThreadStore;
  resolvePlayerById: (playerId: string) => { id: string; name: string } | undefined;
  isAiPlayer: (playerId: string) => boolean;
  hasLiveSocket: (playerId: string) => boolean;
  lastSeen?: (() => Promise<ReadonlyArray<LastSeenRow>>) | undefined;
  /** Whether a House is a guest's (its stored profile is still provisional); a live guest session is checked first. */
  isGuestHouse?: ((playerId: string) => Promise<boolean>) | undefined;
  /** Injected in tests; the real clock, Math.random and setTimeout otherwise. */
  random?: (() => number) | undefined;
  setTimer?: AiHouseRepliesDeps["setTimer"] | undefined;
  sendJson: (socket: WebSocket, payload: unknown) => void;
  fanoutPlayerPayloads: (payloadsByPlayerId: Map<string, unknown[]>) => void;
  recordGatewayEvent: (level: "info" | "warn" | "error", event: string, payload?: Record<string, unknown>) => void;
  now: () => number;
};

export type HouseThreadService = {
  /** True when the message was a HOUSE_THREAD_* message (handled or refused). */
  handle: (message: ClientMessage, playerId: string, isGuest: boolean, socket: WebSocket) => Promise<boolean>;
  /** Periodic upkeep: bounds the rate limiter and read markers and logs the store's size. */
  maintain: () => void;
};

export const createHouseThreadService = (deps: HouseThreadServiceDeps): HouseThreadService => {
  const isAi = (playerId: string): boolean => deps.isAiPlayer(playerId) || isAiHouseId(playerId);
  const limiter = new CommandRateLimiter({ capacity: HOUSE_MESSAGE_RATE_LIMIT_PER_MINUTE, refillPerSecond: HOUSE_MESSAGE_RATE_LIMIT_PER_MINUTE / 60 });
  const activityFor = createHouseActivitySource({
    lastSeen: deps.lastSeen,
    hasLiveSocket: deps.hasLiveSocket,
    isContestHouse: (playerId) => deps.resolvePlayerById(playerId) !== undefined,
    isAiPlayer: isAi,
    now: deps.now,
    onReadFailed: (error) => deps.recordGatewayEvent("warn", "gateway_house_activity_read_failed", { error: String(error) })
  });
  let statsAt = 0;
  const aiReplies = createAiHouseReplies({
    store: deps.store, hasLiveSocket: deps.hasLiveSocket, now: deps.now, random: deps.random ?? Math.random, recordGatewayEvent: deps.recordGatewayEvent,
    setTimer: deps.setTimer ?? ((task, delayMs) => { const handle = setTimeout(task, delayMs); handle.unref?.(); return { clear: () => clearTimeout(handle) }; })
  });

  // Every new entry (a message, or an offer recorded by house-thread-offers.ts) goes to both Houses' sockets.
  deps.store.onAppended = (entry, toPlayerId) => {
    deps.fanoutPlayerPayloads(new Map([
      [entry.fromPlayerId, [{ type: "HOUSE_THREAD_ENTRY", otherPlayerId: toPlayerId, entry }]],
      [toPlayerId, [{ type: "HOUSE_THREAD_ENTRY", otherPlayerId: entry.fromPlayerId, entry }]]
    ]));
  };

  const blockedReason = async (playerId: string, otherId: string, isGuest: boolean): Promise<string | undefined> => {
    if (isGuest) return HOUSE_MESSAGE_GUEST_REASON;
    if (isDepartedHouseId(otherId)) return HOUSE_MESSAGE_DEPARTED_REASON;
    if (!isAi(otherId) && (await deps.isGuestHouse?.(otherId).catch(() => false))) return HOUSE_MESSAGE_GUEST_RECIPIENT_REASON;
    return undefined;
  };

  // A departed House (account erased) is no longer in the contest, but its thread can still be read.
  const otherHouse = (playerId: string, targetPlayerId: string): string | undefined => {
    if (targetPlayerId === playerId) return undefined;
    return deps.resolvePlayerById(targetPlayerId)?.id ?? (isDepartedHouseId(targetPlayerId) ? targetPlayerId : undefined);
  };

  const refuse = (socket: WebSocket, otherPlayerId: string, message: string, retryAfterMs?: number): void =>
    deps.sendJson(socket, { type: "HOUSE_THREAD_REFUSED", otherPlayerId, message, ...(retryAfterMs === undefined ? {} : { retryAfterMs }) });

  const send = async (message: Extract<ClientMessage, { type: "HOUSE_THREAD_SEND" }>, playerId: string, isGuest: boolean, socket: WebSocket): Promise<void> => {
    const otherId = otherHouse(playerId, message.targetPlayerId);
    if (!otherId) return refuse(socket, message.targetPlayerId, "That House isn't in this contest.");
    const blocked = await blockedReason(playerId, otherId, isGuest);
    if (blocked) {
      deps.recordGatewayEvent("info", "gateway_house_message_blocked", { reason: isGuest ? "guest_sender" : blocked === HOUSE_MESSAGE_GUEST_RECIPIENT_REASON ? "guest_recipient" : "departed" });
      return refuse(socket, otherId, blocked);
    }
    const refusal = houseMessageRefusal(message.text);
    const text = cleanHouseMessage(message.text);
    if (refusal || !text) return refuse(socket, otherId, refusal ?? "Write a message first.");
    const decision = limiter.tryConsume(playerId, deps.now());
    if (!decision.allowed) {
      deps.recordGatewayEvent("warn", "gateway_house_message_throttled", { playerId, retryAfterMs: decision.retryAfterMs ?? 0 });
      return refuse(socket, otherId, "You're sending messages too fast. Wait a moment.", decision.retryAfterMs ?? 0);
    }
    try {
      deps.store.append({ fromPlayerId: playerId, toPlayerId: otherId, at: deps.now(), kind: "message", text });
      // The sender has read everything up to their own message.
      deps.store.markRead(playerId, otherId);
      if (isAi(otherId)) aiReplies.onMessageToAi(playerId, otherId);
    } catch (error) {
      deps.recordGatewayEvent("error", "gateway_house_message_store_failed", { error: String(error) });
      refuse(socket, otherId, "Couldn't send that. Try again.");
    }
  };

  const handle: HouseThreadService["handle"] = async (message, playerId, isGuest, socket) => {
    if (message.type === "HOUSE_THREAD_SEND") {
      await send(message, playerId, isGuest, socket);
      return true;
    }
    if (message.type === "HOUSE_THREAD_OPEN") {
      const otherId = otherHouse(playerId, message.targetPlayerId);
      if (!otherId) {
        refuse(socket, message.targetPlayerId, "That House isn't in this contest.");
        return true;
      }
      const reason = await blockedReason(playerId, otherId, isGuest);
      deps.sendJson(socket, { type: "HOUSE_THREAD", otherPlayerId: otherId, entries: deps.store.list(playerId, otherId), canMessage: !reason, ...(reason ? { blockedReason: reason } : {}) });
      deps.store.markRead(playerId, otherId);
      return true;
    }
    if (message.type === "HOUSE_THREAD_READ") {
      const otherId = otherHouse(playerId, message.targetPlayerId);
      if (otherId) deps.store.markRead(playerId, otherId);
      return true;
    }
    if (message.type === "HOUSE_THREADS_SYNC") {
      deps.sendJson(socket, { type: "HOUSE_THREADS_SUMMARY", unread: Object.fromEntries(deps.store.unreadCounts(playerId)), activity: await activityFor(playerId) });
      return true;
    }
    return false;
  };

  return {
    handle,
    maintain: () => {
      const now = deps.now();
      limiter.pruneRefilled(now);
      aiReplies.prune();
      deps.store.pruneReadMarkers();
      if (now - statsAt < STATS_INTERVAL_MS) return;
      statsAt = now;
      deps.recordGatewayEvent("info", "gateway_house_thread_stats", {
        entries: deps.store.entryCount(),
        throttledHouses: limiter.trackedPlayerCount,
        aiReplyThreads: aiReplies.trackedThreads(),
        aiReplies: { ...aiHouseReplyDiagnostics },
        ...houseThreadDiagnostics,
        offersRecorded: houseThreadOfferDiagnostics.recorded,
        offerRecordFailures: houseThreadOfferDiagnostics.failures
      });
    }
  };
};
