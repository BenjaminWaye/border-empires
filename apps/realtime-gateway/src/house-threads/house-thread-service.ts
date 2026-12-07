import {
  HOUSE_MESSAGE_DEPARTED_REASON,
  HOUSE_MESSAGE_GUEST_REASON,
  HOUSE_MESSAGE_GUEST_RECIPIENT_REASON,
  HOUSE_MESSAGE_BLOCKED_BY_REASON,
  HOUSE_MESSAGE_RATE_LIMIT_PER_MINUTE,
  HOUSE_MESSAGE_YOU_BLOCKED_REASON,
  cleanHouseMessage,
  houseMessageRefusal,
  isAiHouseId,
  isDepartedHouseId,
  type ClientMessage
} from "@border-empires/shared";
import type { WebSocket } from "ws";

import { CommandRateLimiter } from "../command-rate-limiter/command-rate-limiter.js";
import { createHouseSafetyHandler, entriesVisibleTo, entryVisibleTo } from "../house-safety/house-safety-handler.js";
import { InMemoryHouseSafetyStore, houseSafetyDiagnostics, type HouseSafetyStore } from "../house-safety/house-safety-store.js";
import { aiHouseReplyDiagnostics, createAiHouseReplies, type AiHouseRepliesDeps } from "./ai-house-replies.js";
import { createHouseActivitySource, type LastSeenRow } from "./house-thread-activity.js";
import { houseThreadOfferDiagnostics } from "./house-thread-offers.js";
import { houseThreadDiagnostics, type HouseThreadStore } from "./house-thread-store.js";

// HOUSE_THREAD_* socket messages (house-thread-messages.ts in shared): open a thread, send a message, mark a
// thread read, and the Diplomacy screen's summary (unread counts and "active recently"). Any House can message any
// House, AI Houses included (they now and then answer: ai-house-replies.ts). Guests are locked out of diplomacy, so
// they can read but not send, and can't be messaged. A House whose account was deleted keeps its thread read-only.
// Sending is rate limited per House with the gateway's token bucket (command-rate-limiter.ts). A House can block
// another (neither can then message the other, and the blocker no longer sees its messages) and report a message or
// a House for review (house-safety-handler.ts).

/** Every 10 minutes the store's size and eviction totals are logged (state-and-persistence-discipline.md). */
const STATS_INTERVAL_MS = 10 * 60_000;

/** The gateway_house_message_blocked event's reason for each refusal line. */
const BLOCK_EVENT_REASON: Record<string, string> = {
  [HOUSE_MESSAGE_GUEST_REASON]: "guest_sender",
  [HOUSE_MESSAGE_GUEST_RECIPIENT_REASON]: "guest_recipient",
  [HOUSE_MESSAGE_YOU_BLOCKED_REASON]: "you_blocked",
  [HOUSE_MESSAGE_BLOCKED_BY_REASON]: "blocked_by"
};

export type HouseThreadServiceDeps = {
  store: HouseThreadStore;
  /** Blocks and reports; an in-memory store when not given (tests). */
  safety?: HouseSafetyStore | undefined;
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

/** What the gateway hands the diplomacy socket handler for threads (build-diplomacy-socket-handler.ts). */
export type HouseThreadWiring = {
  store?: HouseThreadStore | undefined;
  safety?: HouseSafetyStore | undefined;
  /** The player funnel's lastSeenAt rows, for "active recently". */
  lastSeen?: () => Promise<ReadonlyArray<LastSeenRow>>;
  /** A guest's House (its stored profile is still provisional) can't be messaged. */
  isGuestHouse?: (playerId: string) => Promise<boolean>;
};

export type HouseThreadService = {
  /** True when the message was a HOUSE_THREAD_* message (handled or refused). */
  handle: (message: ClientMessage, playerId: string, isGuest: boolean, socket: WebSocket) => Promise<boolean>;
  /** Periodic upkeep: bounds the rate limiter and read markers and logs the store's size. */
  maintain: () => void;
};

export const createHouseThreadService = (deps: HouseThreadServiceDeps): HouseThreadService => {
  const isAi = (playerId: string): boolean => deps.isAiPlayer(playerId) || isAiHouseId(playerId);
  const safety = deps.safety ?? new InMemoryHouseSafetyStore();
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

  // Every new entry (a message, or an offer recorded by house-thread-offers.ts) goes to both Houses' sockets, as
  // each may see it: a House that blocked the sender gets its offers without their notes and none of its messages.
  deps.store.onAppended = (entry, toPlayerId) => {
    const forRecipient = entryVisibleTo(entry, toPlayerId, safety.hasBlocked(toPlayerId, entry.fromPlayerId) ? new Set([entry.fromPlayerId]) : new Set());
    deps.fanoutPlayerPayloads(new Map([
      [entry.fromPlayerId, [{ type: "HOUSE_THREAD_ENTRY", otherPlayerId: toPlayerId, entry }]],
      ...(forRecipient ? [[toPlayerId, [{ type: "HOUSE_THREAD_ENTRY", otherPlayerId: entry.fromPlayerId, entry: forRecipient }]] as [string, unknown[]]] : [])
    ]));
  };

  const blockedReason = async (playerId: string, otherId: string, isGuest: boolean): Promise<string | undefined> => {
    if (isGuest) return HOUSE_MESSAGE_GUEST_REASON;
    if (isDepartedHouseId(otherId)) return HOUSE_MESSAGE_DEPARTED_REASON;
    if (safety.hasBlocked(playerId, otherId)) return HOUSE_MESSAGE_YOU_BLOCKED_REASON;
    if (safety.hasBlocked(otherId, playerId)) return HOUSE_MESSAGE_BLOCKED_BY_REASON;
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
      deps.recordGatewayEvent("info", "gateway_house_message_blocked", { reason: BLOCK_EVENT_REASON[blocked] ?? "departed" });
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

  const sendThread = async (socket: WebSocket, playerId: string, otherId: string, isGuest: boolean): Promise<void> => {
    const reason = await blockedReason(playerId, otherId, isGuest);
    const blockedByMe = safety.hasBlocked(playerId, otherId);
    const entries = entriesVisibleTo(deps.store.list(playerId, otherId), playerId, blockedByMe ? new Set([otherId]) : new Set());
    deps.sendJson(socket, { type: "HOUSE_THREAD", otherPlayerId: otherId, entries, canMessage: !reason, ...(reason ? { blockedReason: reason } : {}), ...(blockedByMe ? { blockedByMe } : {}) });
    deps.store.markRead(playerId, otherId);
  };

  const safetyHandler = createHouseSafetyHandler({
    store: deps.store, safety, otherHouse, sendThread, sendJson: deps.sendJson, recordGatewayEvent: deps.recordGatewayEvent, now: deps.now,
    nameOf: (playerId) => deps.resolvePlayerById(playerId)?.name
  });

  const handle: HouseThreadService["handle"] = async (message, playerId, isGuest, socket) => {
    if (await safetyHandler.handle(message, playerId, isGuest, socket)) return true;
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
      await sendThread(socket, playerId, otherId, isGuest);
      return true;
    }
    if (message.type === "HOUSE_THREAD_READ") {
      const otherId = otherHouse(playerId, message.targetPlayerId);
      if (otherId) deps.store.markRead(playerId, otherId);
      return true;
    }
    if (message.type === "HOUSE_THREADS_SYNC") {
      const blocked = safety.blockedBy(playerId);
      const unread = [...deps.store.unreadCounts(playerId)].filter(([otherId]) => !blocked.has(otherId));
      deps.sendJson(socket, { type: "HOUSE_THREADS_SUMMARY", unread: Object.fromEntries(unread), activity: await activityFor(playerId) });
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
      safetyHandler.prune();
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
        offerRecordFailures: houseThreadOfferDiagnostics.failures,
        blocks: safety.blockCount(),
        reports: safety.reportCount(),
        throttledReporters: safetyHandler.trackedReporters(),
        safety: { ...houseSafetyDiagnostics }
      });
    }
  };
};
