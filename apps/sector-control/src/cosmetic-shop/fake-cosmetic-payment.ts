// In-memory stand-ins for the shop's outside systems, for tests and local runs
// with the fake payment provider. They take no money and grant nothing.
import type { CheckoutStatus } from "../providers/providers.js";
import type { CosmeticGrantGateway, CosmeticPaymentProvider } from "./cosmetic-shop-providers.js";

export class FakeCosmeticPaymentProvider implements CosmeticPaymentProvider {
  readonly statuses = new Map<string, CheckoutStatus>();
  readonly refunded: string[] = [];
  failCheckout = false;

  async createCheckout(input: { orderId: string }): Promise<{ paymentRef: string; checkoutUrl: string }> {
    if (this.failCheckout) throw new Error("fake checkout failure");
    const paymentRef = `fake-cosmetic-${input.orderId}`;
    if (!this.statuses.has(paymentRef)) this.statuses.set(paymentRef, "open");
    return { paymentRef, checkoutUrl: `https://checkout.invalid/${paymentRef}` };
  }

  async getCheckoutStatus(paymentRef: string): Promise<CheckoutStatus> {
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
  failNext = 0;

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

  async revoke(accountUid: string, cosmeticId: string): Promise<void> {
    this.maybeFail();
    this.owned.get(accountUid)?.add(`revoked:${cosmeticId}`);
  }
}
