// What the web shop and the hosting service (apps/sector-control) agree on
// for buying a cosmetic product (docs/hosted-sectors-plan.md, step 8e).
//
// A cosmetic is digital content: the buyer keeps no right to withdraw once it
// is delivered only if they asked for delivery at once, acknowledged losing
// the right, and were sent a confirmation (Terms of Sale section 7a,
// docs/legal-drafts/ai-review-2026-11-28.md, answer 2). The second box
// therefore differs from a hosted sector's.
import { HOSTED_SECTOR_CONSENT_TERMS, HOSTED_SECTOR_TERMS_VERSION, consentFingerprint } from "../hosted-sector/hosted-sector-contract.js";
import { cosmeticProduct, type CosmeticProduct } from "./cosmetics.js";

export const COSMETIC_CONSENT_TERMS = HOSTED_SECTOR_CONSENT_TERMS;
export const COSMETIC_CONSENT_DELIVER_NOW = "I ask for this item to be added to my account now, and I understand that I then lose my right to withdraw.";

/** Fingerprint of both statements as this build shows them; the hosting service accepts only its own. */
export const COSMETIC_CONSENT_WORDING = consentFingerprint(`${COSMETIC_CONSENT_TERMS}\n${COSMETIC_CONSENT_DELIVER_NOW}`);

/** Sent with a cosmetic order when both boxes were ticked. */
export type CosmeticConsent = { termsVersion: string; wording: string; acceptedTerms: true; requestedDelivery: true };

/** "ok", "outdated" (both ticked on a page with older terms or wording) or "missing". */
export const checkCosmeticConsent = (value: unknown): "ok" | "outdated" | "missing" => {
  if (typeof value !== "object" || value === null) return "missing";
  const consent = value as Record<string, unknown>;
  if (consent.acceptedTerms !== true || consent.requestedDelivery !== true) return "missing";
  return consent.termsVersion === HOSTED_SECTOR_TERMS_VERSION && consent.wording === COSMETIC_CONSENT_WORDING ? "ok" : "outdated";
};

/** Shown next to the price before paying. */
export const COSMETIC_PRICE_FACTS =
  "One single payment, tax included. Bought once per account and kept for as long as Border Empires runs. It changes only how your House looks and gives no advantage in play.";

/**
 * Where an order stands, as the shop sees it. "delivered" is the one state in
 * which the account owns what it bought.
 */
export const COSMETIC_ORDER_STATES = ["awaiting_payment", "paid", "delivered", "cancelled", "refunded", "revoked"] as const;
export type CosmeticOrderState = (typeof COSMETIC_ORDER_STATES)[number];

/** A product the shop sells, or undefined: only titled bundles and single cosmetics in COSMETIC_PRODUCTS are sold. */
export const sellableCosmeticProduct = (productId: unknown): CosmeticProduct | undefined =>
  typeof productId === "string" ? cosmeticProduct(productId) : undefined;
