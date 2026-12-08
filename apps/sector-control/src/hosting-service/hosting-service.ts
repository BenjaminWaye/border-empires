// What players can ask the hosting service to do: order a sector, invite
// friends, join, and enter. Everything that happens without a player (creating
// the server, retries, refunds, teardown) is in hosting-reconciler.ts.
import { HOSTED_SECTOR_MAP_SIZES, HOSTED_SECTOR_PRICE_USD_CENTS, type HostedSectorOptions, type HostedSectorVisibility, type SectorBoard } from "@border-empires/shared";

import { isSubscriptionSector, type HostingStore, type SectorInvite, type SectorRecord, type SectorState } from "../hosting-store/hosting-store.js";
import type { HostingAlert, PaymentProvider } from "../providers/providers.js";
import type { SectorTicketSigner } from "../sector-ticket/sector-ticket-signer.js";
import type { HostingConfig } from "./hosting-config.js";
import { consentRecord } from "./hosting-consent.js";
import { PURCHASES_PAUSED_MESSAGE } from "./hosting-disputes.js";
import { createWithdrawalService } from "./hosting-withdrawal.js";
import { createFundingService, type ContributionEvent, type FundingErrorCode, type FundingView } from "./hosting-funding.js";
import { sectorBoardUrl, sectorWsUrl } from "../sector-address/sector-address.js";
import { claimGalaxyStar, STAR_TAKEN_MESSAGE } from "../galaxy-stars/galaxy-star-claim.js";
import { createSubscriptionOrder } from "../subscriptions/subscription-order.js";
import { SUBSCRIPTION_REQUIRED_MESSAGE, type SubscriptionGate } from "../subscriptions/subscription-service.js";

/** The signed-in caller, as verified from their Firebase ID token. */
/** `email` is the token's address; it is kept only when verified, for the emails about a purchase (hosting-email). */
export type HostingAccount = { uid: string; isGuest: boolean; emailVerified: boolean; email?: string };

export type HostingErrorCode =
  | "SALES_CLOSED" | "ACCOUNT_REQUIRED" | "EMAIL_NOT_VERIFIED" | "ALREADY_HOSTING" | "PAYMENT_UNAVAILABLE"
  | "NOT_FOUND" | "NOT_HOST" | "NOT_MEMBER" | "SECTOR_CLOSED" | "SECTOR_NOT_READY" | "SECTOR_FULL"
  | "INVITE_INVALID" | "TOO_MANY_INVITES" | "WITHDRAWAL_NOT_AVAILABLE" | FundingErrorCode | "STAR_TAKEN"
  // Hosting subscriptions (docs/hosting-subscriptions-plan.md).
  | "SUBSCRIPTION_REQUIRED" | "HOSTING_FULL" | "NO_SUBSCRIPTION" | "ALREADY_SUBSCRIBED";
export type HostingResult<T> = ({ ok: true } & T) | { ok: false; code: HostingErrorCode; message: string };

/** What a member is shown. Never includes payment or server references. */
export type SectorView = {
  sectorId: string;
  state: SectorState;
  role: "host" | "member";
  options: HostedSectorOptions;
  members: number;
  humanPlaces: number;
  createdAt: number;
  openedAt?: number;
  endedAt?: number;
  /** Only for the host, only while payment is outstanding. */
  checkoutUrl?: string;
  /** True when creation has failed at least once since payment: "taking longer than expected". */
  delayed: boolean;
  /** Chosen on the order form and fixed once paid. */
  visibility: HostedSectorVisibility;
  /** Only while the sector is being split-funded. */
  funding?: FundingView;
  /** True while this account can withdraw from what it paid for here: shows the "Withdraw from contract" button. */
  canWithdraw: boolean;
  /**
   * The sector server's public `/sector/board` (day, Houses, top standings), once it has an
   * address and is open or ended: the Sector Map reads it before entering, with no ticket
   * (docs/sector-map-plan.md §4.1). Board data is public under Q9.
   */
  boardUrl?: string;
  /** That board as the hosting service last read it (sector-boards/), while open: the client then need not fetch it. */
  board?: SectorBoard;
};

/**
 * `paymentRef` is the provider's reference for the payment, when the event
 * carries one. A refund says whether it returned the whole payment; a dispute
 * (chargeback) carries the provider's dispute id, so its closing can be matched.
 */
export type PaymentEvent =
  | { eventId: string; kind: "paid" | "expired"; sectorId: string; paymentRef?: string }
  | { eventId: string; kind: "refunded"; sectorId: string; fullRefund: boolean }
  | { eventId: string; kind: "disputed" | "dispute_closed"; sectorId: string; disputeId: string };
/** Everything the payment webhook can report: about a whole sector, or about one share of a split-funded one. */
export type HostingPaymentEvent = PaymentEvent | ContributionEvent;

export type HostingServiceDeps = {
  store: HostingStore;
  payment: PaymentProvider;
  signTicket: SectorTicketSigner;
  alert: HostingAlert;
  config: HostingConfig;
  now: () => number;
  /** Random, URL-safe, lowercase. Injected so tests are deterministic. */
  newId: (length: number) => string;
  /** Keeps the address of an account that buys or joins, for the emails about that sector (hosting-mailer.ts). */
  rememberAddress?: (account: HostingAccount) => void;
  /** The latest board read from an open sector's server (sector-listing-service.ts). */
  boardFor?: (sectorId: string) => SectorBoard | undefined;
  /** Who is subscribed, and whether a hosting slot is free (subscriptions/). Asked when hosting with config.subscriptionsEnabled, and when joining or entering a subscription sector. */
  subscriptions?: SubscriptionGate;
};

/** A sector people can still be invited to and join. */
const JOINABLE: readonly SectorState[] = ["awaiting_payment", "funding", "creating", "open"];

const fail = (code: HostingErrorCode, message: string): { ok: false; code: HostingErrorCode; message: string } => ({ ok: false, code, message });

export const createHostingService = (deps: HostingServiceDeps) => {
  const { store, config } = deps;
  /**
   * Joining and entering a sector hosted under a subscription need an active one; without a gate nobody
   * has one. A sector bought before subscriptions keeps letting its members in (SectorRecord.billing).
   */
  const unsubscribed = (accountUid: string, sector: SectorRecord): boolean =>
    isSubscriptionSector(sector) && deps.subscriptions?.isActive(accountUid) !== true;
  const funding = createFundingService(deps);
  const withdrawal = createWithdrawalService(deps);

  const boardOf = (sector: SectorRecord): { board?: SectorBoard } => {
    const board = sector.state === "open" ? deps.boardFor?.(sector.sectorId) : undefined;
    return board ? { board } : {};
  };

  const view = (sector: SectorRecord, role: "host" | "member", accountUid: string): SectorView => {
    const fundingView = funding.view(sector, accountUid);
    return {
      sectorId: sector.sectorId,
      state: sector.state,
      role,
      options: sector.options,
      members: store.countMembers(sector.sectorId),
      humanPlaces: HOSTED_SECTOR_MAP_SIZES[sector.options.mapSize].humanPlaces,
      createdAt: sector.createdAt,
      ...(sector.openedAt !== undefined ? { openedAt: sector.openedAt } : {}),
      ...(sector.endedAt !== undefined ? { endedAt: sector.endedAt } : {}),
      ...(role === "host" && sector.state === "awaiting_payment" && sector.checkoutUrl ? { checkoutUrl: sector.checkoutUrl } : {}),
      delayed: sector.state === "creating" && sector.createAttempts > 0,
      visibility: sector.visibility ?? "private",
      ...(fundingView ? { funding: fundingView } : {}),
      canWithdraw: withdrawal.canWithdraw(accountUid, sector.sectorId),
      ...((sector.state === "open" || sector.state === "ended") && sector.hostname ? { boardUrl: sectorBoardUrl(sector.hostname) } : {}),
      ...boardOf(sector)
    };
  };

  const hostedBy = (account: HostingAccount, sectorId: string): HostingResult<{ sector: SectorRecord }> => {
    const sector = store.getSector(sectorId);
    // The same answer for "no such sector" and "not yours", so ids cannot be probed.
    if (!sector || !store.getMember(sectorId, account.uid)) return fail("NOT_FOUND", "No such sector.");
    if (sector.hostUid !== account.uid) return fail("NOT_HOST", "Only the host can do this.");
    return { ok: true, sector };
  };

  const sectorFull = (sector: SectorRecord): boolean => store.countMembers(sector.sectorId) >= HOSTED_SECTOR_MAP_SIZES[sector.options.mapSize].humanPlaces;

  /**
   * Whether a non-member may join an open subscription sector by entering it. Adds nobody:
   * issueTicket adds the member once their ticket is signed (addOpenSectorMember).
   * A sector bought before subscriptions has a ticketless server, entered without the hosting service.
   */
  const mayJoinOpenSector = (account: HostingAccount, sector: SectorRecord): { ok: true } | { ok: false; code: HostingErrorCode; message: string } => {
    if (!isSubscriptionSector(sector) || sector.visibility !== "open" || sector.state !== "open") return fail("NOT_MEMBER", "You are not a member of this sector.");
    if (account.isGuest && !config.allowGuestMembers) return fail("ACCOUNT_REQUIRED", "Sign in with an account to join a hosted sector.");
    if (unsubscribed(account.uid, sector)) return fail("SUBSCRIPTION_REQUIRED", SUBSCRIPTION_REQUIRED_MESSAGE);
    if (sectorFull(sector)) return fail("SECTOR_FULL", "This sector has no places left.");
    return { ok: true };
  };

  /** No awaits between the place count and the insert, as in acceptInvite: the count is taken again after signing. */
  const addOpenSectorMember = (account: HostingAccount, sector: SectorRecord): boolean => {
    if (store.getMember(sector.sectorId, account.uid)) return true;
    if (sectorFull(sector)) return false;
    store.addMember({ sectorId: sector.sectorId, accountUid: account.uid, role: "member", joinedAt: deps.now() });
    deps.rememberAddress?.(account);
    return true;
  };

  const refundClosedOrder = async (sector: SectorRecord, event: PaymentEvent): Promise<void> => {
    const paymentRef = ("paymentRef" in event ? event.paymentRef : undefined) ?? sector.paymentRef;
    try {
      if (!paymentRef) throw new Error("no payment reference to refund");
      await deps.payment.refund(paymentRef);
      deps.alert("payment_for_unknown_sector", { sectorId: sector.sectorId, kind: "paid_while_cancelled_refunded" });
    } catch (error) {
      // Thrown on, so the provider redelivers the event and the refund is tried again.
      deps.alert("payment_for_unknown_sector", { sectorId: sector.sectorId, kind: "paid_while_cancelled_refund_failed", error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  };

  return {
    /** `consent` is what the order form sent; nothing is sold without both boxes ticked. `visibility` is fixed from here on. */
    async createOrder(account: HostingAccount, options: HostedSectorOptions, consent: unknown, visibility: HostedSectorVisibility = "private", starIndex?: number): Promise<HostingResult<{ sector: SectorView }>> {
      if (!config.salesEnabled) return fail("SALES_CLOSED", "Hosting is not on sale right now.");
      if (account.isGuest) return fail("ACCOUNT_REQUIRED", "Sign in with an account to host a sector.");
      if (!account.emailVerified) return fail("EMAIL_NOT_VERIFIED", "Verify your email address to host a sector.");
      if (store.hasOpenDispute(account.uid)) return fail("PURCHASES_PAUSED", PURCHASES_PAUSED_MESSAGE);
      if (config.subscriptionsEnabled) {
        // The subscription is the purchase: no checkout, and the order form's consent is not asked again.
        const made = createSubscriptionOrder({ store, gate: deps.subscriptions, now: deps.now, newId: deps.newId }, account.uid, options, visibility, starIndex);
        if (!made.ok) return made;
        deps.rememberAddress?.(account);
        return { ok: true, sector: view(made.sector, "host", account.uid) };
      }
      const agreed = consentRecord(consent, deps.now());
      if (!agreed.ok) return fail(agreed.code, agreed.message);
      const existing = store.liveSectorForHost(account.uid);
      // A second press of Buy gets the same order and the same checkout back.
      if (existing?.state === "awaiting_payment" && existing.checkoutUrl) return { ok: true, sector: view(existing, "host", account.uid) };
      if (existing) return fail("ALREADY_HOSTING", "You already have a hosted sector running.");

      const now = deps.now();
      const sectorId = `s-${deps.newId(10)}`;
      const star = claimGalaxyStar(store, starIndex, sectorId);
      if (star === undefined) return fail("STAR_TAKEN", STAR_TAKEN_MESSAGE);
      store.insertSector({
        sectorId, hostUid: account.uid, options, state: "awaiting_payment",
        amountCents: HOSTED_SECTOR_PRICE_USD_CENTS, currency: "usd", createdAt: now, updatedAt: now, createAttempts: 0, consent: agreed.record,
        ...(visibility === "open" ? { visibility: "open" as const } : {}),
        starIndex: star
      });
      // The host is a member from the start, so the invite link can go out while they pay.
      store.addMember({ sectorId, accountUid: account.uid, role: "host", joinedAt: now });
      try {
        const checkout = await deps.payment.createCheckout({ sectorId, accountUid: account.uid, amountCents: HOSTED_SECTOR_PRICE_USD_CENTS, currency: "usd", options, createdAt: now });
        store.transitionSector(sectorId, ["awaiting_payment"], { paymentRef: checkout.paymentRef, checkoutUrl: checkout.checkoutUrl }, deps.now());
      } catch (error) {
        store.transitionSector(sectorId, ["awaiting_payment"], { state: "cancelled", lastError: error instanceof Error ? error.message : String(error) }, deps.now());
        return fail("PAYMENT_UNAVAILABLE", "Payment could not be started. Nothing was charged; please try again.");
      }
      const sector = store.getSector(sectorId);
      if (!sector) throw new Error(`sector ${sectorId} vanished after insert`);
      deps.rememberAddress?.(account);
      return { ok: true, sector: view(sector, "host", account.uid) };
    },

    /** Split funding: open a bar instead of paying in full (plan section 12). */
    openFundingBar(account: HostingAccount, options: HostedSectorOptions, visibility: HostedSectorVisibility = "private", starIndex?: number): HostingResult<{ sector: SectorView }> {
      // Subscriptions replace split funding: a bar would be a way to host without one.
      if (config.subscriptionsEnabled) return fail("SALES_CLOSED", "Split funding has been replaced by subscriptions.");
      const opened = funding.openFundingBar(account, options, visibility, starIndex);
      if (!opened.ok) return opened;
      deps.rememberAddress?.(account);
      return { ok: true, sector: view(opened.sector, "host", account.uid) };
    },

    /** Split funding: pledge a share. Returns the checkout to complete it. */
    async contribute(account: HostingAccount, sectorId: string, amountCents: number, consent: unknown) {
      const result = await funding.contribute(account, sectorId, amountCents, consent);
      if (result.ok) deps.rememberAddress?.(account);
      return result;
    },

    /**
     * Applies a verified event from the payment provider. Safe to call any
     * number of times with the same event: every change is guarded by the
     * state it expects, and the event id is recorded after it is applied, so
     * a crash in between repeats the (harmless) change instead of losing it.
     */
    async handlePaymentEvent(event: HostingPaymentEvent): Promise<{ applied: boolean }> {
      const now = deps.now();
      // Providers deliver events more than once; a repeat changes nothing and alerts nobody.
      if (store.hasPaymentEvent(event.eventId)) return { applied: false };
      if ("contributionId" in event) {
        const result = await funding.handleContributionEvent(event);
        store.recordPaymentEvent(event.eventId, now);
        return result;
      }
      const sector = store.getSector(event.sectorId);
      if (!sector) {
        deps.alert("payment_for_unknown_sector", { sectorId: event.sectorId, kind: event.kind });
        store.recordPaymentEvent(event.eventId, now);
        return { applied: false };
      }
      let applied = false;
      if (event.kind === "paid") {
        applied = store.transitionSector(sector.sectorId, ["awaiting_payment"], { state: "creating", paidAt: now, createAttempts: 0 }, now);
        // Money arrived for an order we had already closed (its checkout was
        // still payable when we gave up on it): return it, and tell the owner.
        if (!applied && sector.state === "cancelled") await refundClosedOrder(sector, event);
      } else if (event.kind === "expired") {
        applied = store.transitionSector(sector.sectorId, ["awaiting_payment"], { state: "cancelled" }, now);
      } else if (event.kind === "refunded" && !event.fullRefund) {
        // A part of the price given back (goodwill for an outage, Terms of Sale
        // section 8): the sector keeps running for every member. The service's
        // own withdrawal refund is no news.
        if (!store.getWithdrawal(sector.sectorId)) deps.alert("partial_refund", { sectorId: sector.sectorId, state: sector.state });
      } else if (event.kind === "refunded") {
        // The whole price given back. The reconciler deletes the server of a refunded sector, if one exists.
        applied = store.transitionSector(sector.sectorId, ["awaiting_payment", "creating", "open", "ended"], { state: "refunded" }, now);
      } else if (event.kind === "disputed") {
        // The account that paid cannot buy again until the dispute is closed. What happens to the sector is the owner's call.
        applied = store.openDispute({ disputeId: event.disputeId, accountUid: sector.hostUid, sectorId: sector.sectorId, openedAt: now });
        deps.alert("payment_dispute", { sectorId: sector.sectorId, state: sector.state });
      } else if (event.kind === "dispute_closed") {
        applied = store.closeDispute(event.disputeId, now);
        deps.alert("payment_dispute_closed", { sectorId: sector.sectorId });
      }
      store.recordPaymentEvent(event.eventId, now);
      return { applied };
    },

    listSectors(account: HostingAccount): SectorView[] {
      return store.listSectorsForAccount(account.uid).map((sector) => view(sector, sector.hostUid === account.uid ? "host" : "member", account.uid));
    },

    getSector(account: HostingAccount, sectorId: string): HostingResult<{ sector: SectorView }> {
      const sector = store.getSector(sectorId);
      const member = sector ? store.getMember(sectorId, account.uid) : undefined;
      if (!sector || !member) return fail("NOT_FOUND", "No such sector.");
      return { ok: true, sector: view(sector, member.role, account.uid) };
    },

    createInvite(account: HostingAccount, sectorId: string): HostingResult<{ invite: SectorInvite }> {
      const owned = hostedBy(account, sectorId);
      if (!owned.ok) return owned;
      if (!JOINABLE.includes(owned.sector.state)) return fail("SECTOR_CLOSED", "This sector is no longer open to new members.");
      const now = deps.now();
      if (store.countActiveInvites(sectorId, now) >= config.maxActiveInvitesPerSector) return fail("TOO_MANY_INVITES", "Revoke an invite link before making another.");
      const invite: SectorInvite = { code: deps.newId(20), sectorId, createdBy: account.uid, createdAt: now, expiresAt: now + config.inviteTtlMs };
      store.insertInvite(invite);
      return { ok: true, invite };
    },

    revokeInvite(account: HostingAccount, code: string): HostingResult<{ revoked: boolean }> {
      const invite = store.getInvite(code);
      if (!invite) return fail("NOT_FOUND", "No such invite.");
      const owned = hostedBy(account, invite.sectorId);
      if (!owned.ok) return owned;
      return { ok: true, revoked: store.revokeInvite(code, deps.now()) };
    },

    /** No awaits between the place count and the insert, so two accepts cannot both take the last place. */
    acceptInvite(account: HostingAccount, code: string): HostingResult<{ sector: SectorView }> {
      if (account.isGuest && !config.allowGuestMembers) return fail("ACCOUNT_REQUIRED", "Sign in with an account to join a hosted sector.");
      const now = deps.now();
      const invite = store.getInvite(code);
      if (!invite || invite.revokedAt !== undefined || invite.expiresAt <= now) return fail("INVITE_INVALID", "This invite link is no longer valid.");
      const sector = store.getSector(invite.sectorId);
      if (!sector || !JOINABLE.includes(sector.state)) return fail("SECTOR_CLOSED", "This sector is no longer open to new members.");
      if (unsubscribed(account.uid, sector)) return fail("SUBSCRIPTION_REQUIRED", SUBSCRIPTION_REQUIRED_MESSAGE);
      if (!store.getMember(sector.sectorId, account.uid)) {
        if (sectorFull(sector)) return fail("SECTOR_FULL", "This sector has no places left.");
        store.addMember({ sectorId: sector.sectorId, accountUid: account.uid, role: "member", joinedAt: now });
      }
      // A member who did not pay still gets the warning before an idle sector closes.
      deps.rememberAddress?.(account);
      return { ok: true, sector: view(sector, sector.hostUid === account.uid ? "host" : "member", account.uid) };
    },

    /** The ticket and address a member's client needs to connect to the sector's own server. */
    /** The withdrawal's confirmation step: what would be refunded. Nothing is done. */
    quoteWithdrawal: (account: HostingAccount, sectorId: string) => withdrawal.quote(account.uid, sectorId),
    /** A confirmed withdrawal: refunds the price less the days used and closes the purchase. */
    withdraw: (account: HostingAccount, sectorId: string, purchaseKey: unknown) => withdrawal.withdraw(account.uid, sectorId, purchaseKey),

    async issueTicket(account: HostingAccount, sectorId: string): Promise<HostingResult<{ ticket: string; expiresAt: number; wsUrl: string }>> {
      const sector = store.getSector(sectorId);
      if (!sector) return fail("NOT_MEMBER", "You are not a member of this sector.");
      // A subscriber joins an open subscription sector by entering it: no invite needed.
      const joining = !store.getMember(sectorId, account.uid);
      if (joining) {
        const may = mayJoinOpenSector(account, sector);
        if (!may.ok) return may;
      }
      if (unsubscribed(account.uid, sector)) return fail("SUBSCRIPTION_REQUIRED", SUBSCRIPTION_REQUIRED_MESSAGE);
      // An ended sector stays enterable while it is up, to look at the final map.
      if ((sector.state !== "open" && sector.state !== "ended") || !sector.hostname) return fail("SECTOR_NOT_READY", "This sector is not open.");
      const signed = await deps.signTicket({ sectorId, accountUid: account.uid });
      // Only a ticket actually issued makes a member: a failed signing (thrown above) adds nobody.
      if (joining && !addOpenSectorMember(account, sector)) return fail("SECTOR_FULL", "This sector has no places left.");
      return { ok: true, ticket: signed.ticket, expiresAt: signed.expiresAt, wsUrl: sectorWsUrl(sector.hostname) };
    }
  };
};

export type HostingService = ReturnType<typeof createHostingService>;
