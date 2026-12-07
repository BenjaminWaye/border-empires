import {
  HOUSE_REPORT_NOTE_MAX_LENGTH,
  HOUSE_REPORTS_PER_HOUR,
  cleanPlainTextLine,
  type ClientMessage,
  type HouseThreadEntry
} from "@border-empires/shared";
import type { WebSocket } from "ws";

import { CommandRateLimiter } from "../command-rate-limiter/command-rate-limiter.js";
import type { HouseThreadStore } from "../house-threads/house-thread-store.js";
import type { HouseSafetyStore } from "./house-safety-store.js";

// HOUSE_BLOCK and HOUSE_REPORT (house-safety.ts in shared), and what a block changes in the threads the house
// thread service serves: a blocked House's messages are hidden from the House that blocked it, its offer notes are
// cut, and its unread count is dropped. Guests may block and report too (they can read threads).

/** A thread entry as `viewerId` may see it; undefined when it is hidden (a message from a House they blocked). */
export const entryVisibleTo = (entry: HouseThreadEntry, viewerId: string, blocked: ReadonlySet<string>): HouseThreadEntry | undefined => {
  if (entry.fromPlayerId === viewerId || !blocked.has(entry.fromPlayerId)) return entry;
  if (entry.kind === "message") return undefined;
  const { text: _hidden, ...rest } = entry;
  return rest;
};

export const entriesVisibleTo = (entries: HouseThreadEntry[], viewerId: string, blocked: ReadonlySet<string>): HouseThreadEntry[] =>
  entries.flatMap((entry) => entryVisibleTo(entry, viewerId, blocked) ?? []);

export type HouseSafetyHandlerDeps = {
  store: HouseThreadStore;
  safety: HouseSafetyStore;
  /** The other House of a thread `playerId` may open, or undefined (house-thread-service.ts). */
  otherHouse: (playerId: string, targetPlayerId: string) => string | undefined;
  nameOf: (playerId: string) => string | undefined;
  /** Sends `playerId` the thread with `otherId` as it now reads (HOUSE_THREAD). */
  sendThread: (socket: WebSocket, playerId: string, otherId: string, isGuest: boolean) => Promise<void>;
  sendJson: (socket: WebSocket, payload: unknown) => void;
  recordGatewayEvent: (level: "info" | "warn" | "error", event: string, payload?: Record<string, unknown>) => void;
  now: () => number;
};

export type HouseSafetyHandler = {
  /** True when the message was HOUSE_BLOCK or HOUSE_REPORT. */
  handle: (message: ClientMessage, playerId: string, isGuest: boolean, socket: WebSocket) => Promise<boolean>;
  prune: () => void;
  trackedReporters: () => number;
};

export const createHouseSafetyHandler = (deps: HouseSafetyHandlerDeps): HouseSafetyHandler => {
  const limiter = new CommandRateLimiter({ capacity: HOUSE_REPORTS_PER_HOUR, refillPerSecond: HOUSE_REPORTS_PER_HOUR / 3600 });

  const result = (socket: WebSocket, otherPlayerId: string, ok: boolean, message: string): void =>
    deps.sendJson(socket, { type: "HOUSE_REPORT_RESULT", otherPlayerId, ok, message });

  const block = async (message: Extract<ClientMessage, { type: "HOUSE_BLOCK" }>, playerId: string, isGuest: boolean, socket: WebSocket): Promise<void> => {
    const otherId = deps.otherHouse(playerId, message.targetPlayerId);
    if (!otherId) return deps.sendJson(socket, { type: "HOUSE_THREAD_REFUSED", otherPlayerId: message.targetPlayerId, message: "That House isn't in this contest." });
    const outcome = deps.safety.setBlocked(playerId, otherId, message.blocked, deps.now());
    deps.recordGatewayEvent("info", "gateway_house_block", { playerId, otherId, outcome });
    if (outcome === "at_cap") deps.sendJson(socket, { type: "HOUSE_THREAD_REFUSED", otherPlayerId: otherId, message: "You've blocked too many Houses. Unblock one first." });
    await deps.sendThread(socket, playerId, otherId, isGuest);
  };

  const report = (message: Extract<ClientMessage, { type: "HOUSE_REPORT" }>, playerId: string, socket: WebSocket): void => {
    const otherId = deps.otherHouse(playerId, message.targetPlayerId);
    if (!otherId) return result(socket, message.targetPlayerId, false, "That House isn't in this contest.");
    let entryText: string | undefined;
    if (message.entryId !== undefined) {
      const entry = deps.store.list(playerId, otherId).find((candidate) => candidate.id === message.entryId);
      if (!entry || entry.fromPlayerId !== otherId) return result(socket, otherId, false, "That message is no longer in the thread.");
      entryText = entry.text;
    }
    const decision = limiter.tryConsume(playerId, deps.now());
    if (!decision.allowed) {
      deps.recordGatewayEvent("warn", "gateway_house_report_throttled", { playerId });
      return result(socket, otherId, false, "You've sent a lot of reports. Try again later.");
    }
    const note = cleanPlainTextLine(message.note, HOUSE_REPORT_NOTE_MAX_LENGTH);
    try {
      const filed = deps.safety.addReport({
        reporterId: playerId, reportedPlayerId: otherId, reason: message.reason, at: deps.now(),
        entryId: message.entryId, entryText, note, reporterName: deps.nameOf(playerId), reportedName: deps.nameOf(otherId)
      });
      deps.recordGatewayEvent("warn", "gateway_house_report_filed", {
        reportId: filed.id, duplicate: filed.duplicate, reporterId: playerId, reportedPlayerId: otherId, reason: message.reason, hasEntry: message.entryId !== undefined
      });
      result(socket, otherId, true, filed.duplicate ? "You already reported that. We'll review it." : "Report sent. We'll review it.");
    } catch (error) {
      deps.recordGatewayEvent("error", "gateway_house_report_store_failed", { error: String(error) });
      result(socket, otherId, false, "Couldn't send that report. Try again.");
    }
  };

  return {
    handle: async (message, playerId, isGuest, socket) => {
      if (message.type === "HOUSE_BLOCK") {
        await block(message, playerId, isGuest, socket);
        return true;
      }
      if (message.type === "HOUSE_REPORT") {
        report(message, playerId, socket);
        return true;
      }
      return false;
    },
    prune: () => limiter.pruneRefilled(deps.now()),
    trackedReporters: () => limiter.trackedPlayerCount
  };
};
