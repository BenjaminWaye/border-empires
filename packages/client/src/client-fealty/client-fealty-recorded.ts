// Fealty as the gateway recorded it (AllianceFealty in shared), never as sizes
// stand now. Owner decisions 2026-11-27 / 2026-11-29: an offer keeps the side
// it was sent with and a bond the liege of the offer that formed it, for its
// whole life; an oath doesn't flip when sizes change. A bond or offer stored
// before every treaty had a liege has none until the gateway gives it one
// (once, persisted); until then it reads "Bound by oath", not as equals.
import { parseAllianceFealty, type AllianceFealty } from "@border-empires/shared";

import type { FealtyLookup, FealtyStanding } from "./client-fealty.js";

/** Your side with `otherPlayerId` from a record; no liege on record (or one who is neither of you) is undefined. */
export const recordedFealtyStanding = (record: AllianceFealty | undefined, me: string, otherPlayerId: string): FealtyStanding | undefined => {
  if (!record?.liegePlayerId) return undefined;
  if (record.liegePlayerId === me) return "DEMAND";
  return record.liegePlayerId === otherPlayerId ? "SWEAR" : undefined;
};

type RecordedRequest = { fromPlayerId: string; toPlayerId: string; fealty?: AllianceFealty };

export type RecordedFealtyState = {
  me: string | undefined;
  allies: readonly string[];
  /** Each bound House's recorded fealty (ALLIANCE_UPDATE / INIT allianceFealty). */
  allianceFealty?: Readonly<Record<string, AllianceFealty>>;
  incomingAllianceRequests: readonly RecordedRequest[];
  outgoingAllianceRequests: readonly RecordedRequest[];
};

/**
 * Your recorded side with each House: the bond's record, else the pending
 * fealty offer's (a pair has at most one), else none.
 */
export const recordedFealtyLookupFor = (state: RecordedFealtyState): FealtyLookup => (otherPlayerId) => {
  const me = state.me ?? "";
  if (!otherPlayerId || !me || otherPlayerId === me) return undefined;
  if (state.allies.includes(otherPlayerId)) return recordedFealtyStanding(state.allianceFealty?.[otherPlayerId], me, otherPlayerId);
  const request =
    state.incomingAllianceRequests.find((r) => r.fromPlayerId === otherPlayerId) ??
    state.outgoingAllianceRequests.find((r) => r.toPlayerId === otherPlayerId);
  return recordedFealtyStanding(request?.fealty, me, otherPlayerId);
};

/** An INIT / ALLIANCE_UPDATE allianceFealty field; missing (an older gateway) or malformed entries are dropped. */
export const allianceFealtyFromMessage = (value: unknown): Record<string, AllianceFealty> => {
  const byAlly: Record<string, AllianceFealty> = {};
  if (typeof value !== "object" || value === null) return byAlly;
  for (const [allyId, raw] of Object.entries(value)) {
    const fealty = parseAllianceFealty(raw);
    if (fealty) byAlly[allyId] = fealty;
  }
  return byAlly;
};

/**
 * Houses you are already sworn to (their record names them liege), but `except`. The rules allow more than one
 * liege, so this only steers the deal screen: Run 7 Day 15, a diplomat swore to a second liege with no warning.
 */
export const swornLiegeIds = (state: Pick<RecordedFealtyState, "me" | "allies" | "allianceFealty">, except?: string): string[] => {
  const me = state.me ?? "";
  if (!me) return [];
  return state.allies.filter((id) => id !== except && recordedFealtyStanding(state.allianceFealty?.[id], me, id) === "SWEAR");
};

/** Your side of an oath that stands: unlike recordedFealtyLookupFor, an offer still waiting is none. */
export const standingOathFor = (state: RecordedFealtyState): FealtyLookup => (otherPlayerId) =>
  otherPlayerId && state.allies.includes(otherPlayerId) ? recordedFealtyLookupFor(state)(otherPlayerId) : undefined;
