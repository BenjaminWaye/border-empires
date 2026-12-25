// Puts the web shop together inside the hosting service (sector-control-app.ts).
import type { FastifyInstance } from "fastify";

import type { HostingEmailOutbox } from "../hosting-email/hosting-email-outbox.js";
import type { HostingAccount } from "../hosting-service/hosting-service.js";
import type { HostingStore } from "../hosting-store/hosting-store.js";
import type { HostingAlert } from "../providers/providers.js";
import type { CosmeticOrderStore } from "./cosmetic-order-store.js";
import type { CosmeticGrantGateway, CosmeticPaymentProvider } from "./cosmetic-shop-providers.js";
import { createCosmeticShopReconciler, type CosmeticPassResult } from "./cosmetic-shop-reconciler.js";
import { registerCosmeticShopRoutes } from "./cosmetic-shop-routes.js";
import { createCosmeticShopService, type CosmeticShopService } from "./cosmetic-shop-service.js";

export type CosmeticShopOptions = {
  orders: CosmeticOrderStore;
  payment: CosmeticPaymentProvider;
  /** The game gateway that hands cosmetics over. Without it nothing is sold. */
  gateway?: CosmeticGrantGateway;
};

export const wireCosmeticShop = (app: FastifyInstance, deps: {
  options: CosmeticShopOptions;
  hosting: HostingStore;
  outbox: HostingEmailOutbox;
  appUrl: string;
  salesEnabled: boolean;
  alert: HostingAlert;
  now: () => number;
  newId: (length: number) => string;
  verifyIdToken: (token: string) => Promise<HostingAccount | undefined>;
  rememberAddress?: (account: HostingAccount) => void;
  /** Whether a confirmation email can go out now, with the current Terms attached. */
  canConfirm: () => boolean;
}): { shop: CosmeticShopService; runOnce: () => Promise<CosmeticPassResult | undefined> } => {
  const { gateway } = deps.options;
  // Without a gateway, or a way to send the confirmation that must come first, a paid cosmetic could never be handed over: the shop stays shut.
  const salesOpen = (): boolean => deps.salesEnabled && gateway !== undefined && deps.canConfirm();
  const shop = createCosmeticShopService({
    orders: deps.options.orders, hosting: deps.hosting, payment: deps.options.payment, outbox: deps.outbox, appUrl: deps.appUrl,
    // Sales are shut without a gateway, so the refusal below is never reached in practice.
    ownedCosmetics: (accountUid) => (gateway ? gateway.listOwned(accountUid) : Promise.reject(new Error("no cosmetic gateway configured"))),
    alert: deps.alert, salesOpen, now: deps.now, newId: deps.newId, ...(deps.rememberAddress ? { rememberAddress: deps.rememberAddress } : {})
  });
  const reconciler = gateway
    ? createCosmeticShopReconciler({ orders: deps.options.orders, shop, payment: deps.options.payment, gateway, outbox: deps.outbox, alert: deps.alert, now: deps.now })
    : undefined;
  registerCosmeticShopRoutes(app, { shop, verifyIdToken: deps.verifyIdToken, salesOpen });
  return { shop, runOnce: async () => reconciler?.runOnce() };
};
