// Hosting subscriptions (docs/hosting-subscriptions-plan.md §2): one row per
// account, kept current by the payment provider's subscription events. The
// row is the only thing the hosting service asks when it decides whether an
// account may host, join or enter a hosted sector.
import type { DatabaseSync } from "node:sqlite";

import type { ConsentRecord } from "../hosting-store/hosting-store.js";

/** Provider statuses that count as paid up, while the paid period lasts. */
export const ACTIVE_SUBSCRIPTION_STATUSES = ["active", "trialing"] as const;

/**
 * Statuses after which the account may start a new subscription: the provider's
 * terminal ones, and "none" (a row that only holds consent). Any other status
 * (active, trialing, past_due, unpaid, incomplete, paused) is a subscription
 * that exists or is being set up, and a second checkout would make a second one.
 */
export const RESUBSCRIBABLE_STATUSES = ["none", "canceled", "incomplete_expired"] as const;

export type SubscriptionRecord = {
  accountUid: string;
  /** The provider's customer, once checkout has completed (needed for the billing portal). */
  customerId?: string;
  subscriptionId?: string;
  /** The provider's status ("active", "trialing", "past_due", "canceled", ...); "none" before any subscription exists. */
  status: string;
  /** End of the paid period, ms. */
  currentPeriodEnd?: number;
  /** True when the subscriber cancelled: it stays active until currentPeriodEnd and then ends. */
  cancelAtPeriodEnd: boolean;
  /** A cancellation set for a fixed time other than the period end, ms. */
  cancelAt?: number;
  /** When the provider created the event last applied, ms: an older event never overwrites a newer one. */
  lastEventAt?: number;
  /** What the subscriber agreed to when they last started a checkout. */
  consent?: ConsentRecord;
  /** When the last checkout was started, ms: another is refused while it may still be completed (subscription-service.ts). */
  checkoutStartedAt?: number;
  updatedAt: number;
};

/** A subscription's state as the provider reported it. */
export type SubscriptionChange = {
  accountUid: string;
  customerId: string;
  subscriptionId: string;
  status: string;
  currentPeriodEnd?: number;
  cancelAtPeriodEnd: boolean;
  cancelAt?: number;
  /** When this state was true, ms: an event's creation time, or when the state was fetched from the provider. */
  eventAt: number;
  /**
   * True when the state was fetched from the provider (its current state), so it is applied unless an
   * earlier-started fetch or a later event got there first. Event data alone needs a strictly later
   * time: two events in the same second (created, then updated) cannot be ordered by time.
   */
  fetched?: boolean;
};

export interface SubscriptionStore {
  get(accountUid: string): SubscriptionRecord | undefined;
  findByCustomer(customerId: string): SubscriptionRecord | undefined;
  /** Keeps the consent given when a checkout starts. Creates the row if needed. */
  recordConsent(accountUid: string, consent: ConsentRecord, now: number): void;
  /** Ties the provider's customer (and subscription, if known) to the account. Leaves the status alone. */
  linkCustomer(accountUid: string, customerId: string, subscriptionId: string | undefined, now: number): void;
  /** Records when a checkout was started (undefined clears it, when starting failed). Creates the row if needed. */
  setCheckoutStartedAt(accountUid: string, startedAt: number | undefined, now: number): void;
  /**
   * Applies a reported state. Returns false, changing nothing, when it is older
   * than the last one applied (or as old, for event data: SubscriptionChange.fetched), or when it is the end of another subscription
   * than the one the account holds now.
   */
  applyChange(change: SubscriptionChange, now: number): boolean;
  isActive(accountUid: string, now: number): boolean;
  countActive(now: number): number;
}

export const isActiveSubscription = (record: Pick<SubscriptionRecord, "status" | "currentPeriodEnd"> | undefined, now: number): boolean =>
  record !== undefined &&
  (ACTIVE_SUBSCRIPTION_STATUSES as readonly string[]).includes(record.status) &&
  // A period end the provider did not report leaves the status to decide.
  (record.currentPeriodEnd === undefined || record.currentPeriodEnd > now);

type Row = {
  account_uid: string;
  customer_id: string | null;
  subscription_id: string | null;
  status: string;
  current_period_end: number | null;
  cancel_at_period_end: number;
  cancel_at: number | null;
  last_event_at: number | null;
  consent_at: number | null;
  consent_terms_version: string | null;
  consent_text: string | null;
  checkout_started_at: number | null;
  updated_at: number;
};

const COLUMNS =
  "account_uid, customer_id, subscription_id, status, current_period_end, cancel_at_period_end, cancel_at, last_event_at, consent_at, consent_terms_version, consent_text, checkout_started_at, updated_at";

const ACTIVE_SQL = `status IN (${ACTIVE_SUBSCRIPTION_STATUSES.map((status) => `'${status}'`).join(", ")}) AND (current_period_end IS NULL OR current_period_end > ?)`;

const fromRow = (row: Row): SubscriptionRecord => ({
  accountUid: row.account_uid,
  ...(row.customer_id !== null ? { customerId: row.customer_id } : {}),
  ...(row.subscription_id !== null ? { subscriptionId: row.subscription_id } : {}),
  status: row.status,
  ...(row.current_period_end !== null ? { currentPeriodEnd: row.current_period_end } : {}),
  cancelAtPeriodEnd: row.cancel_at_period_end === 1,
  ...(row.cancel_at !== null ? { cancelAt: row.cancel_at } : {}),
  ...(row.last_event_at !== null ? { lastEventAt: row.last_event_at } : {}),
  ...(row.consent_at !== null && row.consent_terms_version !== null && row.consent_text !== null
    ? { consent: { at: row.consent_at, termsVersion: row.consent_terms_version, text: row.consent_text } }
    : {}),
  ...(row.checkout_started_at !== null ? { checkoutStartedAt: row.checkout_started_at } : {}),
  updatedAt: row.updated_at
});

export class SqliteSubscriptionStore implements SubscriptionStore {
  constructor(private readonly db: DatabaseSync) {}

  applySchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS hosting_subscriptions (
        account_uid TEXT PRIMARY KEY,
        customer_id TEXT,
        subscription_id TEXT,
        status TEXT NOT NULL,
        current_period_end INTEGER,
        cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
        cancel_at INTEGER,
        last_event_at INTEGER,
        consent_at INTEGER,
        consent_terms_version TEXT,
        consent_text TEXT,
        checkout_started_at INTEGER,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS hosting_subscriptions_customer_idx ON hosting_subscriptions (customer_id);
    `);
    // Added after the table was first made; added in place to an existing database.
    const columns = (this.db.prepare("PRAGMA table_info(hosting_subscriptions)").all() as Array<{ name: string }>).map((info) => info.name);
    if (!columns.includes("checkout_started_at")) this.db.exec("ALTER TABLE hosting_subscriptions ADD COLUMN checkout_started_at INTEGER");
  }

  get(accountUid: string): SubscriptionRecord | undefined {
    const row = this.db.prepare(`SELECT ${COLUMNS} FROM hosting_subscriptions WHERE account_uid = ?`).get(accountUid) as Row | undefined;
    return row ? fromRow(row) : undefined;
  }

  findByCustomer(customerId: string): SubscriptionRecord | undefined {
    const row = this.db.prepare(`SELECT ${COLUMNS} FROM hosting_subscriptions WHERE customer_id = ? ORDER BY updated_at DESC LIMIT 1`).get(customerId) as Row | undefined;
    return row ? fromRow(row) : undefined;
  }

  private ensureRow(accountUid: string, now: number): void {
    this.db.prepare(`INSERT OR IGNORE INTO hosting_subscriptions (account_uid, status, updated_at) VALUES (?, 'none', ?)`).run(accountUid, now);
  }

  recordConsent(accountUid: string, consent: ConsentRecord, now: number): void {
    this.ensureRow(accountUid, now);
    this.db
      .prepare(`UPDATE hosting_subscriptions SET consent_at = ?, consent_terms_version = ?, consent_text = ?, updated_at = ? WHERE account_uid = ?`)
      .run(consent.at, consent.termsVersion, consent.text, now, accountUid);
  }

  linkCustomer(accountUid: string, customerId: string, subscriptionId: string | undefined, now: number): void {
    this.ensureRow(accountUid, now);
    this.db
      .prepare(`UPDATE hosting_subscriptions SET customer_id = ?, subscription_id = COALESCE(subscription_id, ?), updated_at = ? WHERE account_uid = ?`)
      .run(customerId, subscriptionId ?? null, now, accountUid);
  }

  setCheckoutStartedAt(accountUid: string, startedAt: number | undefined, now: number): void {
    this.ensureRow(accountUid, now);
    this.db.prepare(`UPDATE hosting_subscriptions SET checkout_started_at = ?, updated_at = ? WHERE account_uid = ?`).run(startedAt ?? null, now, accountUid);
  }

  applyChange(change: SubscriptionChange, now: number): boolean {
    const existing = this.get(change.accountUid);
    const last = existing?.subscriptionId === change.subscriptionId ? existing.lastEventAt : undefined;
    if (last !== undefined && (change.fetched === true ? change.eventAt < last : change.eventAt <= last)) return false;
    // The end of an earlier subscription must not cancel the one the account holds now.
    if (existing?.subscriptionId !== undefined && existing.subscriptionId !== change.subscriptionId && isActiveSubscription(existing, now) && !isActiveSubscription(change, now)) {
      return false;
    }
    this.ensureRow(change.accountUid, now);
    this.db
      .prepare(
        `UPDATE hosting_subscriptions SET customer_id = ?, subscription_id = ?, status = ?, current_period_end = ?, cancel_at_period_end = ?, cancel_at = ?, last_event_at = ?, updated_at = ?
         WHERE account_uid = ?`
      )
      .run(
        change.customerId, change.subscriptionId, change.status, change.currentPeriodEnd ?? null, change.cancelAtPeriodEnd ? 1 : 0, change.cancelAt ?? null,
        change.eventAt, now, change.accountUid
      );
    return true;
  }

  isActive(accountUid: string, now: number): boolean {
    return isActiveSubscription(this.get(accountUid), now);
  }

  countActive(now: number): number {
    const row = this.db.prepare(`SELECT COUNT(*) AS n FROM hosting_subscriptions WHERE ${ACTIVE_SQL}`).get(now) as { n: number };
    return Number(row.n);
  }
}
