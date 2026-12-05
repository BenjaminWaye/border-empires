// A kept charge's held status in words: "Held since Wed 21:29", "Broken Wed 21:40"
// or "Not held". The Charges card (client-house-charges-deck.ts) and your profile
// (client-house-charges-profile.ts) both use it, so they can never disagree about
// the same push. Playtest 2026-11-25: the card read "Held since 21:29" while the
// profile row said only "Held"/"Not held" from its own separate rule.
import type { HouseChargeView, HouseChargesPayload } from "@border-empires/shared";

export const formatHouseChargeWhen = (epochMs: number): string =>
  new Date(epochMs).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });

export type HouseChargeHeldStatus = { kind: "held" | "lost" | "none"; text: string };

export const houseChargeHeldStatus = (
  charge: Pick<HouseChargeView, "held" | "completeSince" | "lostAt">,
  formatWhen: (epochMs: number) => string = formatHouseChargeWhen
): HouseChargeHeldStatus => {
  if (charge.held) return { kind: "held", text: `Held${charge.completeSince !== undefined ? ` since ${formatWhen(charge.completeSince)}` : ""}` };
  if (charge.lostAt !== undefined) return { kind: "lost", text: `Broken ${formatWhen(charge.lostAt)}` };
  return { kind: "none", text: "Not held" };
};

/**
 * Whether a charge is still in the House's deck. Once the keep choice closes, a charge that was not kept is
 * discarded (owner 2026-12-05): the Charges panel drops its card, and a "Show on map" highlight left on it
 * no longer draws on either map renderer or in the docked cards. If nothing is marked kept, all stay.
 */
export const houseChargeInDeck = (
  payload: Pick<HouseChargesPayload, "charges" | "choiceClosesAt">,
  charge: Pick<HouseChargeView, "kept">,
  nowMs: number = Date.now()
): boolean => charge.kept || nowMs < payload.choiceClosesAt || !payload.charges.some((entry) => entry.kept);
