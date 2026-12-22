// Accepting a demand for fealty while already sworn makes a second liege. The rules allow it, so Accept
// says who you already serve and asks for a second tap, on the offer dock and in the Diplomacy list alike.
// (Run 7 Day 15: a diplomat swore to a second liege with no warning.)
import type { AllianceFealty } from "@border-empires/shared";

import { recordedFealtyStanding, swornLiegeIds, type RecordedFealtyState } from "./client-fealty-recorded.js";

type FealtyRequest = { id: string; fromPlayerId: string; fealty?: AllianceFealty };
export type SecondLiegeState = Partial<Pick<RecordedFealtyState, "me" | "allies" | "allianceFealty">> & { incomingAllianceRequests?: readonly FealtyRequest[] };

/** An accept the server hasn't answered counts as sent for this long; the offer dock waits as long (OFFER_DOCK_PENDING_MS). */
export const FEALTY_ACCEPT_PENDING_MS = 15_000;
const acceptSentAt = new Map<string, number>();

/** Call when an accept of a fealty offer goes out, from any surface. */
export const fealtyAcceptSent = (requestId: string, nowMs: number): void => {
  for (const [id, at] of acceptSentAt) if (nowMs - at > FEALTY_ACCEPT_PENDING_MS) acceptSentAt.delete(id);
  acceptSentAt.set(requestId, nowMs);
};
const isAcceptPending = (requestId: string, nowMs: number): boolean => {
  const at = acceptSentAt.get(requestId);
  return at !== undefined && nowMs - at <= FEALTY_ACCEPT_PENDING_MS;
};

/** The warning on an incoming offer that would make its sender another liege of yours; undefined for every other offer. */
export const secondLiegeNote = (state: SecondLiegeState, request: FealtyRequest, nameOf: (playerId: string) => string | undefined, nowMs = Date.now()): string | undefined => {
  const me = state.me ?? "";
  if (!me || recordedFealtyStanding(request.fealty, me, request.fromPlayerId) !== "SWEAR") return undefined;
  const lieges = swornLiegeIds({ me, allies: state.allies ?? [], ...(state.allianceFealty ? { allianceFealty: state.allianceFealty } : {}) }, request.fromPlayerId);
  // An accepted demand still on its way makes a liege too: two demands accepted back to back skipped the warning.
  const onTheWay = (state.incomingAllianceRequests ?? [])
    .filter((r) => r.fromPlayerId !== request.fromPlayerId && isAcceptPending(r.id, nowMs) && recordedFealtyStanding(r.fealty, me, r.fromPlayerId) === "SWEAR")
    .map((r) => r.fromPlayerId);
  if (lieges.length + onTheWay.length === 0) return undefined;
  const names = [...lieges, ...onTheWay].map((id) => nameOf(id)?.trim() || "another House").join(" and ");
  return `Already ${lieges.length > 0 ? "sworn" : "swearing"} to ${names}. Accepting adds another liege.`;
};

/** How long a first tap on Accept stays armed. */
export const SECOND_LIEGE_CONFIRM_MS = 10_000;

let armed: { requestId: string; until: number } | undefined;

/** The Diplomacy list's Accept on a fealty offer: waiting for its second tap, sent and unanswered, or plain (undefined). */
export type FealtyAcceptState = "confirm" | "sending" | undefined;
export const fealtyAcceptState = (requestId: string, nowMs: number): FealtyAcceptState =>
  isAcceptPending(requestId, nowMs) ? "sending" : armed?.requestId === requestId && nowMs <= armed.until ? "confirm" : undefined;

/** A tap on the Diplomacy list's Accept: true when it only armed the button, false when the offer should be accepted. */
export const secondLiegeTapArms = (state: SecondLiegeState & { incomingAllianceRequests: readonly FealtyRequest[] }, requestId: string, nowMs: number): boolean => {
  const wasArmed = fealtyAcceptState(requestId, nowMs) === "confirm";
  armed = undefined;
  const request = state.incomingAllianceRequests.find((r) => r.id === requestId);
  if (wasArmed || !request || !secondLiegeNote(state, request, () => undefined, nowMs)) return false;
  armed = { requestId, until: nowMs + SECOND_LIEGE_CONFIRM_MS };
  return true;
};
