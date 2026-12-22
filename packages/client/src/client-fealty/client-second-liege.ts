// Accepting a demand for fealty while already sworn makes a second liege. The rules allow it, so Accept
// says who you already serve and asks for a second tap, on the offer dock and in the Diplomacy list alike.
// (Run 7 Day 15: a diplomat swore to a second liege with no warning.)
import type { AllianceFealty } from "@border-empires/shared";

import { recordedFealtyStanding, swornLiegeIds, type RecordedFealtyState } from "./client-fealty-recorded.js";

export type SecondLiegeState = Partial<Pick<RecordedFealtyState, "me" | "allies" | "allianceFealty">>;
type FealtyRequest = { id: string; fromPlayerId: string; fealty?: AllianceFealty };

/** The warning on an incoming offer that would make its sender another liege of yours; undefined for every other offer. */
export const secondLiegeNote = (state: SecondLiegeState, request: FealtyRequest, nameOf: (playerId: string) => string | undefined): string | undefined => {
  const me = state.me ?? "";
  if (!me || recordedFealtyStanding(request.fealty, me, request.fromPlayerId) !== "SWEAR") return undefined;
  const lieges = swornLiegeIds({ me, allies: state.allies ?? [], ...(state.allianceFealty ? { allianceFealty: state.allianceFealty } : {}) }, request.fromPlayerId);
  if (lieges.length === 0) return undefined;
  const names = lieges.map((id) => nameOf(id)?.trim() || "another House").join(" and ");
  return `Already sworn to ${names}. Accepting adds another liege.`;
};

/** How long a first tap on Accept stays armed. */
export const SECOND_LIEGE_CONFIRM_MS = 10_000;

let armed: { requestId: string; until: number } | undefined;

/** The Diplomacy-list offer whose Accept is waiting for its second tap. */
export const armedSecondLiegeRequestId = (nowMs: number): string | undefined => (armed && nowMs <= armed.until ? armed.requestId : undefined);

/** A tap on the Diplomacy list's Accept: true when it only armed the button, false when the offer should be accepted. */
export const secondLiegeTapArms = (state: SecondLiegeState & { incomingAllianceRequests: readonly FealtyRequest[] }, requestId: string, nowMs: number): boolean => {
  const wasArmed = armedSecondLiegeRequestId(nowMs) === requestId;
  armed = undefined;
  const request = state.incomingAllianceRequests.find((r) => r.id === requestId);
  if (wasArmed || !request || !secondLiegeNote(state, request, () => undefined)) return false;
  armed = { requestId, until: nowMs + SECOND_LIEGE_CONFIRM_MS };
  return true;
};
