// Wires the hosting service together: store, providers, ticket signer, HTTP
// routes and the reconciler loop. main.ts supplies the real database and the
// real ID-token verifier; tests supply their own.
import { randomBytes } from "node:crypto";

import { HOSTED_SECTOR_TERMS_VERSION } from "@border-empires/shared";

import Fastify, { type FastifyInstance } from "fastify";

import { addCorsHeaders } from "../../../realtime-gateway/src/http-routes/cors-headers.js";
import type { HostingConfig } from "../hosting-service/hosting-config.js";
import { createGalaxyCreditor, createGalaxyCreditSigner, galaxyCreditOutstanding, type GalaxyCreditPost } from "../galaxy-credit/galaxy-credit.js";
import type { GalaxyCreditLog } from "../galaxy-credit/galaxy-credit-log.js";
import type { HostedResultsStore } from "../hosting-results/hosted-results.js";
import type { HostingEmailOutbox } from "../hosting-email/hosting-email-outbox.js";
import { createHostingMailer, type HostingTermsAttachment } from "../hosting-email/hosting-mailer.js";
import type { HostingEmailTransport } from "../hosting-email/resend-email-transport.js";
import { wireCosmeticShop, type CosmeticShopOptions } from "../cosmetic-shop/wire-cosmetic-shop.js";
import { createHostingReconciler } from "../hosting-service/hosting-reconciler.js";
import { createHostingService, type HostingAccount } from "../hosting-service/hosting-service.js";
import type { HostingStore } from "../hosting-store/hosting-store.js";
import { registerHostingRoutes, type HostingRoutesDeps } from "../http-routes/hosting-routes.js";
import { registerSectorListingRoutes } from "../http-routes/sector-listing-routes.js";
import { backfillGalaxyStars, galaxyStarsView } from "../galaxy-stars/galaxy-star-claim.js";
import type { SectorBoardCacheOptions } from "../sector-boards/sector-board-cache.js";
import { createSectorListingService } from "../sector-boards/sector-listing-service.js";
import type { HostingAlert, PaymentProvider, ServerProvider, SubscriptionProvider } from "../providers/providers.js";
import { createSubscriptionService } from "../subscriptions/subscription-service.js";
import type { SubscriptionStore } from "../subscriptions/subscription-store.js";
import { createSectorTicketSigner } from "../sector-ticket/sector-ticket-signer.js";

export type SectorControlAppOptions = {
  store: HostingStore;
  payment: PaymentProvider;
  servers: ServerProvider;
  config: HostingConfig;
  ticketPrivateKeyPem: string;
  verifyIdToken: (token: string) => Promise<HostingAccount | undefined>;
  parsePaymentWebhook: HostingRoutesDeps["parsePaymentWebhook"];
  reconcileIntervalMs: number;
  /** How often every open sector's board is read for the listing (sector-boards/). Default a minute. */
  boardRefreshIntervalMs?: number;
  /** For tests and the load test: how boards are read. */
  boardCache?: SectorBoardCacheOptions;
  alert?: HostingAlert;
  /** Where results are saved before a server is deleted (plan step 8d). */
  results?: HostedResultsStore;
  /** Player emails (plan step 8c). Without an outbox none are written; without a transport they wait in it. */
  email?: { outbox: HostingEmailOutbox; transport?: HostingEmailTransport; terms?: HostingTermsAttachment; appUrl: string };
  /** Credits open sectors' crownings to the main galaxy after each reconciler pass (galaxy-credit/). */
  galaxyCredit?: { url: string; log: GalaxyCreditLog; post?: GalaxyCreditPost };
  /** The web shop for cosmetics (plan step 8e). Needs `email`: a cosmetic is handed over only after its confirmation is sent. */
  cosmeticShop?: CosmeticShopOptions;
  /** Hosting subscriptions. Required when config.subscriptionsEnabled. */
  subscriptions?: { store: SubscriptionStore; provider: SubscriptionProvider };
  now?: () => number;
  logger?: boolean;
};

const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** Random, lowercase, URL-safe. 36 symbols: each byte is reduced without a noticeable bias for ids of this size. */
export const randomId = (length: number): string => Array.from(randomBytes(length), (byte) => ID_ALPHABET[byte % ID_ALPHABET.length]).join("");

export const createSectorControlApp = (options: SectorControlAppOptions): { app: FastifyInstance; runReconcilerOnce: () => Promise<void>; refreshBoardsOnce: () => Promise<void>; startReconciler: () => void; close: () => Promise<void> } => {
  const app = Fastify({ logger: options.logger ?? false });
  const now = options.now ?? (() => Date.now());
  // Until an alert channel is wired (Slack, in a later PR), alerts go to the log at error level so they are not lost.
  const alert: HostingAlert = options.alert ?? ((kind, details) => { app.log.error({ hostingAlert: kind, ...details }, "hosting alert"); });
  const mailer = options.email
    ? createHostingMailer({ store: options.store, outbox: options.email.outbox, alert, appUrl: options.email.appUrl, now,
      ...(options.email.transport ? { transport: options.email.transport } : {}), ...(options.email.terms ? { terms: options.email.terms } : {}) })
    : undefined;
  // Sectors from before galaxy stars get one each, once, so every listed sector has a place on the map.
  const starsPlaced = backfillGalaxyStars(options.store);
  if (starsPlaced > 0) app.log.info({ starsPlaced }, "galaxy stars given to sectors from before stars");
  if (options.config.subscriptionsEnabled && !options.subscriptions) throw new Error("subscriptions are enabled but no subscription store was given");
  const rememberAddress = mailer
    ? (account: HostingAccount): void => {
        // Runs after the purchase or join is stored: a failure here must not turn that success into an error.
        try {
          mailer.rememberAddress(account);
        } catch (error) {
          app.log.error({ err: error }, "hosting email address could not be kept");
        }
      }
    : undefined;
  const subscriptions = options.subscriptions
    ? createSubscriptionService({
        store: options.store, subscriptions: options.subscriptions.store, provider: options.subscriptions.provider, config: options.config, alert, now,
        ...(rememberAddress ? { rememberAddress } : {})
      })
    : undefined;
  const listing = createSectorListingService({ store: options.store, ...(options.boardCache ? { board: options.boardCache } : {}) });
  const service = createHostingService({
    store: options.store, payment: options.payment, alert, config: options.config, now, newId: randomId,
    boardFor: (sectorId) => listing.boardFor(sectorId),
    signTicket: createSectorTicketSigner({ privateKeyPem: options.ticketPrivateKeyPem, now }),
    ...(rememberAddress ? { rememberAddress } : {}),
    ...(subscriptions ? { subscriptions: subscriptions.gate } : {})
  });
  const reconciler = createHostingReconciler({
    store: options.store, payment: options.payment, servers: options.servers, alert, config: options.config, now,
    ...(options.results ? { results: options.results } : {}),
    ...(options.galaxyCredit ? { galaxyCreditOutstanding: galaxyCreditOutstanding(options.galaxyCredit.log) } : {}),
    ...(mailer
      ? {
          mailer,
          onSectorOpened: (sector) => {
            try {
              mailer.sectorReady(sector);
            } catch (error) {
              app.log.error({ err: error, sectorId: sector.sectorId }, "hosting ready email could not be written");
            }
          },
          onEmailPass: (result) => {
            if ("error" in result) app.log.error({ hostingEmail: result }, "hosting email pass failed");
            else if (result.sent > 0 || result.pending > 0) app.log.info({ hostingEmail: result }, "hosting emails");
          }
        }
      : {})
  });

  const cosmetics = options.cosmeticShop && options.email
    ? wireCosmeticShop(app, {
      options: options.cosmeticShop, hosting: options.store, outbox: options.email.outbox, appUrl: options.email.appUrl,
      salesEnabled: options.config.salesEnabled, alert, now, newId: randomId, verifyIdToken: options.verifyIdToken,
      // Delivery waits for the confirmation (Terms 7a): without a way to send it, with these Terms, nothing is sold.
      canConfirm: () => mailer?.canSend() === true && options.email?.terms?.version === HOSTED_SECTOR_TERMS_VERSION,
      ...(mailer
        ? {
            rememberAddress: (account: HostingAccount) => {
              try {
                mailer.rememberAddress(account);
              } catch (error) {
                app.log.error({ err: error }, "shop buyer's email address could not be saved");
              }
            }
          }
        : {})
    })
    : undefined;
  // The client is served from the play origin and calls this API on the API origin with a bearer token (no cookies).
  addCorsHeaders(app);
  registerHostingRoutes(app, {
    service,
    verifyIdToken: options.verifyIdToken,
    parsePaymentWebhook: options.parsePaymentWebhook,
    ...(subscriptions ? { subscriptions } : {}),
    ...(cosmetics ? { handleCosmeticPaymentEvent: (event) => cosmetics.shop.handlePaymentEvent(event) } : {}),
    onWebhookRejected: () => { app.log.warn("hosting payment webhook rejected: signature did not verify"); }
  });
  registerSectorListingRoutes(app, listing, () => galaxyStarsView(options.store));
  app.get("/hosting/health", async () => ({ ok: true, salesEnabled: options.config.salesEnabled, subscriptionsEnabled: options.config.subscriptionsEnabled, sectors: options.store.countSectorsByState(), boards: listing.stats() }));

  let boardTimer: NodeJS.Timeout | undefined;
  const refreshBoardsOnce = async (): Promise<void> => {
    try {
      await listing.refresh();
      const stats = listing.stats();
      if (stats.lastPassFailures > 0) app.log.warn({ sectorBoards: stats }, "sector boards not read");
    } catch (error) {
      app.log.error({ err: error }, "sector board pass failed");
    }
  };
  const galaxyCreditor = options.galaxyCredit
    ? createGalaxyCreditor({
      store: options.store, servers: options.servers, log: options.galaxyCredit.log, url: options.galaxyCredit.url, alert, now,
      sign: createGalaxyCreditSigner(options.ticketPrivateKeyPem, now), ...(options.galaxyCredit.post ? { post: options.galaxyCredit.post } : {})
    })
    : undefined;
  let timer: NodeJS.Timeout | undefined;
  let running = false;
  const runReconcilerOnce = async (): Promise<void> => {
    // A slow pass must not overlap the next one.
    if (running) return;
    running = true;
    try {
      await reconciler.runOnce();
      await galaxyCreditor?.runOnce();
    } catch (error) {
      app.log.error({ err: error }, "hosting reconciler pass failed");
    }
    // After the hosting pass, which sends the outbox: a cosmetic whose confirmation just went out is handed over now.
    // Its own try: a failing hosting pass must not stop deliveries, refunds or take-backs the Terms promise.
    try {
      const shopPass = await cosmetics?.runOnce();
      if (shopPass && (shopPass.delivered + shopPass.refunded + shopPass.revoked + shopPass.settled + shopPass.failures) > 0) app.log.info({ cosmeticShop: shopPass }, "cosmetic shop pass");
    } catch (error) {
      app.log.error({ err: error }, "cosmetic shop pass failed");
    } finally {
      running = false;
    }
  };
  return {
    app,
    runReconcilerOnce,
    refreshBoardsOnce,
    startReconciler: () => {
      if (!boardTimer) {
        boardTimer = setInterval(() => { void refreshBoardsOnce(); }, options.boardRefreshIntervalMs ?? 60_000);
        void refreshBoardsOnce();
      }
      if (timer) return;
      timer = setInterval(() => { void runReconcilerOnce(); }, options.reconcileIntervalMs);
      void runReconcilerOnce();
    },
    close: async () => {
      if (timer) clearInterval(timer);
      if (boardTimer) clearInterval(boardTimer);
      await app.close();
    }
  };
};
