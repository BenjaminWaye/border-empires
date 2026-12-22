// The truce an incoming offer actually gives. A new truce's clock starts when it
// is offered (offeredTruceEndsAt), so a 24h offer accepted 2h later runs 22h;
// playtest 2026-11-27: "my 24h truce ran as an 11h one" because the accept
// button and the confirmation only ever said "truce". Extensions add their own
// hours to the running truce.
//
// One clock for every surface (run 7, PR 8): the offer dock, the Diplomacy
// list and the Chronicle each worked the time left out their own way (time
// since this client first saw the offer, which a reload restarted; the raw
// device clock; the hours first offered), so one offer read three ways. All of
// them now read truceOfferRemainingMs on the server's clock and print it with
// truceLengthLabel.
import { offeredTruceEndsAt } from "../client-diplomacy-trade/client-treaty-requests.js";
import { serverClock } from "../client-server-clock/client-server-clock.js";
import type { ActiveTruceView, TruceRequest } from "../client-types.js";

const MINUTE_MS = 60_000;

/** Time left until a server-clock deadline, once the client has a server timestamp to align with. */
export type ServerRemaining = (serverDeadline: number, nowMs: number) => number | undefined;

export const serverClockRemaining: ServerRemaining = (serverDeadline, nowMs) =>
  serverClock.synced() ? serverClock.toLocal(serverDeadline) - nowMs : undefined;

type TruceOfferTimes = Pick<TruceRequest, "createdAt" | "expiresAt" | "durationHours" | "extendsTruce">;

/** When the offer stops, on the server's clock: a new truce's end (its clock runs from the offer), or an extension's answer deadline. */
export const truceOfferEndsAt = (request: TruceOfferTimes): number => Math.min(request.expiresAt, offeredTruceEndsAt(request) ?? Infinity);

/**
 * Time the offer has left: for a new truce, the truce you'd get by accepting now. Read on the server's
 * clock; before the first server timestamp, on the device clock. Never counted from when this client
 * first saw the offer, so a reload doesn't restart it.
 */
export const truceOfferRemainingMs = (request: TruceOfferTimes, nowMs: number, serverRemaining: ServerRemaining = serverClockRemaining): number => {
  const endsAt = truceOfferEndsAt(request);
  return Math.max(0, serverRemaining(endsAt, nowMs) ?? endsAt - nowMs);
};

/** The one rounding: "3h 50m", "12h", or "40m" under an hour (minutes rounded up). */
export const truceLengthLabel = (remainingMs: number): string => {
  const minutes = Math.max(1, Math.ceil(remainingMs / MINUTE_MS));
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes}m`;
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
};

/** The length a new truce would have if accepted at `nowMs`; undefined for an extension offer. */
export const offeredTruceLength = (request: TruceOfferTimes, nowMs: number, serverRemaining?: ServerRemaining): string | undefined =>
  request.extendsTruce ? undefined : truceLengthLabel(truceOfferRemainingMs(request, nowMs, serverRemaining));

/** "Accept 22h truce"; plain "Accept" for an extension (its row says the hours it adds). */
export const acceptTruceLabel = (length: string | undefined, verb = "Accept"): string => (length ? `${verb} ${length} truce` : verb);

/**
 * Negotiated truces that an update started or extended: new partners, or a later end than before.
 * A Court armistice is imposed, not agreed, so it is left out.
 */
export const agreedTruces = (before: readonly ActiveTruceView[], after: readonly ActiveTruceView[]): Array<ActiveTruceView & { extended: boolean }> => {
  const previousEnd = new Map(before.map((truce) => [truce.otherPlayerId, truce.endsAt]));
  return after
    .filter((truce) => truce.origin !== "court")
    .flatMap((truce) => {
      const was = previousEnd.get(truce.otherPlayerId);
      if (was !== undefined && truce.endsAt <= was) return [];
      return [{ ...truce, extended: was !== undefined }];
    });
};
