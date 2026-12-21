// An AI said yes to a truce offer but the accept failed (the truce changed,
// a lockout began, the payment is being returned). Run 7 playtest: the offer
// left Sent with no word, so the sender never learnt the answer. The sender
// now gets "Milo couldn't complete the truce: <reason>" with the re-sync.

/** "Milo couldn't complete the truce: the truce changed since this offer was made." */
export const aiTruceAcceptFailureNotice = (aiName: string, reason: string, offerWithdrawn: boolean): string => {
  const trimmed = reason.trim().replace(/[.\s]+$/, "");
  // "withdrawn" also gives it the client's warn tone, so a gone offer isn't marked as an agreed truce.
  return `${aiName} couldn't complete the truce: ${trimmed || "unknown reason"}.${offerWithdrawn ? " Offer withdrawn." : ""}`;
};

type TruceUpdatePayload = { type?: unknown; outgoingTruceRequests?: unknown; announcement?: unknown };

/** The TRUCE_UPDATE among one player's payloads. */
const truceUpdateOf = (payloads: unknown[] | undefined): TruceUpdatePayload | undefined =>
  payloads?.find((payload): payload is TruceUpdatePayload =>
    Boolean(payload) && typeof payload === "object" && (payload as TruceUpdatePayload).type === "TRUCE_UPDATE");

/**
 * Adds the notice to the sender's TRUCE_UPDATE in a re-sync; worded by whether
 * the offer is still pending (one stuck refunding stays until its refund lands).
 * Returns false when there is no update to carry it.
 */
export const addAiTruceAcceptFailureNotice = (
  payloadsByPlayerId: Map<string, unknown[]>,
  offer: { id: string; fromPlayerId: string },
  aiName: string,
  reason: string
): boolean => {
  const update = truceUpdateOf(payloadsByPlayerId.get(offer.fromPlayerId));
  if (!update) return false;
  const outgoing = Array.isArray(update.outgoingTruceRequests) ? (update.outgoingTruceRequests as Array<{ id?: unknown }>) : [];
  const stillPending = outgoing.some((request) => request?.id === offer.id);
  update.announcement = aiTruceAcceptFailureNotice(aiName, reason, !stillPending);
  return true;
};
