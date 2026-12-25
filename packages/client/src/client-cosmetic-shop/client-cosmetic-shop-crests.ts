// House crests in the Court (the web shop): every paid crest, each as an
// insignia in the buyer's own House colour, USD 0.99 each (owner request
// 2026-12-15, docs/cosmetics.md "Paid crests"). Two shelves: the foil-edged
// Prism series (owner decision 2026-12-22), and the waystation crests (owner
// decision 2026-12-21), which can also be found when a waystation is opened.
import { PAID_CREST_PRODUCTS, isCrestCosmeticId, type CosmeticProduct } from "@border-empires/shared";

import { isPrismCrest } from "../client-house-crest/client-house-crest-art.js";

/** Whether a product is a single paid crest (shown on a crest shelf). */
export const isCrestProduct = (product: CosmeticProduct): boolean =>
  product.title === undefined && product.grants.length === 1 && isCrestCosmeticId(product.grants[0]) && product.grants[0] === product.id;

/** Whether a crest product is one of the Prism series. */
export const isPrismProduct = (product: CosmeticProduct): boolean => {
  const crest = product.grants[0];
  return isCrestProduct(product) && isCrestCosmeticId(crest) && isPrismCrest(crest);
};

/** The price every paid crest is sold at, for the shelves' subheads. */
export const CREST_PRICE_CENTS = PAID_CREST_PRODUCTS[0].priceUsdCents;
