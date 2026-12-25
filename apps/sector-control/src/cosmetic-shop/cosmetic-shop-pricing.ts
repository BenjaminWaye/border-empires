// What a new cosmetic order costs, given what the account owns on the game
// gateway and what its other orders already cover (owner decision
// 2026-12-23: the shop never sells a look the account already has, and a set
// charges only its missing pieces).
//
// The gateway only knows what has been granted. An order of another product
// that is paid or delivered but not yet granted covers its pieces too, so they
// are not charged twice. An order of another product still awaiting payment
// may or may not be paid: a product sharing a piece with it waits until that
// checkout is paid or closed, rather than guessing.
import { cosmeticOrderAmountCents, cosmeticProduct, type CosmeticProduct } from "@border-empires/shared";

import type { CosmeticOrderRecord } from "./cosmetic-order-store.js";

export type CosmeticOrderPrice =
  | { kind: "price"; amountCents: number }
  | { kind: "owned" }
  /** Another open checkout includes a piece of this product: `productName` is that checkout's product. */
  | { kind: "overlapping_checkout"; productName: string };

const sharesPiece = (a: CosmeticProduct, b: CosmeticProduct): boolean => a.grants.some((id) => b.grants.includes(id));

/** The price of `product` for an account owning `owned`, with `orders` its recent orders (any product). */
export const priceCosmeticOrder = (product: CosmeticProduct, owned: readonly string[], orders: readonly CosmeticOrderRecord[]): CosmeticOrderPrice => {
  const covered = new Set(owned);
  for (const order of orders) {
    if (order.productId === product.id) continue;
    const other = cosmeticProduct(order.productId);
    if (!other || !sharesPiece(product, other)) continue;
    if (order.state === "awaiting_payment") return { kind: "overlapping_checkout", productName: other.name };
    if (order.state === "paid" || order.state === "delivered") for (const id of other.grants) covered.add(id);
  }
  const amountCents = cosmeticOrderAmountCents(product, [...covered]);
  return amountCents === undefined ? { kind: "owned" } : { kind: "price", amountCents };
};
