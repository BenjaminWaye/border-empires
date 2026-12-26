// In-memory stand-ins for the shop's outside systems, for tests and local runs
// with the fake payment provider. They take no money and grant nothing real.
import { cosmeticProduct } from "@border-empires/shared";

import type { CheckoutStatus } from "../providers/providers.js";
import type { CosmeticGrantGateway, CosmeticPaymentProvider } from "./cosmetic-shop-providers.js";

export class FakeCosmeticPaymentProvider implements CosmeticPaymentProvider {
  readonly statuses = new Map<string, CheckoutStatus>();
  readonly refunded: string[] = [];
  failCheckout = false;
  /** Payment refs whose status cannot be read. */
  readonly failStatusFor = new Set<string>();
  statusChecks = 0;
  /** While true, a new checkout waits until releaseCheckout(). */
  holdCheckout = false;
  private held: Array<() => void> = [];

  releaseCheckout(): void {
    this.holdCheckout = false;
    for (const release of this.held.splice(0)) release();
  }

  /** Every checkout asked for, with the amount the buyer would pay. */
  readonly checkouts: Array<{ orderId: string; productId: string; amountCents: number }> = [];

  async createCheckout(input: { orderId: string; product: { id: string }; amountCents: number }): Promise<{ paymentRef: string; checkoutUrl: string }> {
    this.checkouts.push({ orderId: input.orderId, productId: input.product.id, amountCents: input.amountCents });
    if (this.holdCheckout) await new Promise<void>((resolve) => this.held.push(resolve));
    if (this.failCheckout) throw new Error("fake checkout failure");
    const paymentRef = `fake-cosmetic-${input.orderId}`;
    if (!this.statuses.has(paymentRef)) this.statuses.set(paymentRef, "open");
    return { paymentRef, checkoutUrl: `https://checkout.invalid/${paymentRef}` };
  }

  async getCheckoutStatus(paymentRef: string): Promise<CheckoutStatus> {
    this.statusChecks += 1;
    if (this.failStatusFor.has(paymentRef)) throw new Error("fake status failure");
    return this.statuses.get(paymentRef) ?? "expired";
  }

  async refund(paymentRef: string): Promise<void> {
    if (!this.refunded.includes(paymentRef)) this.refunded.push(paymentRef);
  }
}

export class FakeCosmeticGrantGateway implements CosmeticGrantGateway {
  /** account -> cosmetic ids. */
  readonly owned = new Map<string, Set<string>>();
  readonly grants: Array<{ accountUid: string; productId: string; grantRef: string }> = [];
  readonly revokes: Array<{ accountUid: string; productId: string; grantRef: string }> = [];
  /** account -> cosmetic ids it owns from outside the shop (a waystation find, an admin grant). */
  readonly found = new Map<string, Set<string>>();
  failNext = 0;
  /** While true, an ownership lookup throws (the gateway could not answer). */
  failOwnership = false;
  /** While true, an ownership lookup never answers. */
  hangOwnership = false;
  ownershipLookups = 0;

  /** The account found `cosmeticIds` outside the shop. */
  give(accountUid: string, ...cosmeticIds: string[]): void {
    const found = this.found.get(accountUid) ?? new Set<string>();
    for (const id of cosmeticIds) found.add(id);
    this.found.set(accountUid, found);
  }

  async listOwned(accountUid: string): Promise<readonly string[]> {
    this.ownershipLookups += 1;
    if (this.hangOwnership) return new Promise<readonly string[]>(() => undefined);
    if (this.failOwnership) throw new Error("fake ownership lookup failure");
    const owned = new Set(this.found.get(accountUid) ?? []);
    for (const marker of this.owned.get(accountUid) ?? []) {
      for (const id of cosmeticProduct(marker.replace(/^product:/, ""))?.grants ?? []) owned.add(id);
    }
    return [...owned];
  }

  private maybeFail(): void {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error("fake gateway failure");
    }
  }

  async grantProduct(accountUid: string, productId: string, grantRef: string): Promise<void> {
    this.maybeFail();
    this.grants.push({ accountUid, productId, grantRef });
    const owned = this.owned.get(accountUid) ?? new Set<string>();
    owned.add(`product:${productId}`);
    this.owned.set(accountUid, owned);
  }

  async revokeProduct(accountUid: string, productId: string, grantRef: string): Promise<void> {
    this.maybeFail();
    this.revokes.push({ accountUid, productId, grantRef });
    this.owned.get(accountUid)?.delete(`product:${productId}`);
  }
}
