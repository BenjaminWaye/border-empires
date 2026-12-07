// Durable record of cosmetic purchases (docs/hosted-sectors-plan.md, step 8e),
// in the hosting service's database next to the sector orders. Ownership
// itself lives in the game gateway (account-cosmetics); this table says what
// was paid for, whether it has been handed over, and whether it must be taken
// back.
//
// awaiting_payment -> paid -> delivered
//                  \-> cancelled  \-> refunded (24 hours undelivered, or refunded in full by the owner)
//                                  \-> revoked (a payment dispute was lost)
//
// Growth: one row per Buy press that reached Stripe, and an account can hold
// at most one live order per product, so the table grows with sales only.
import type { DatabaseSync } from "node:sqlite";

import { COSMETIC_ORDER_STATES, type CosmeticOrderState } from "@border-empires/shared";

import type { ConsentRecord } from "../hosting-store/hosting-store.js";

/** States in which an order holds the account's one purchase of that product. */
export const LIVE_COSMETIC_ORDER_STATES: readonly CosmeticOrderState[] = ["awaiting_payment", "paid", "delivered"];

export type CosmeticOrderRecord = {
  orderId: string;
  accountUid: string;
  productId: string;
  state: CosmeticOrderState;
  amountCents: number;
  currency: string;
  paymentRef?: string;
  checkoutUrl?: string;
  consent: ConsentRecord;
  createdAt: number;
  updatedAt: number;
  paidAt?: number;
  /** Set just before the first grant request: from then on a refund must also take the cosmetic back. */
  grantStartedAt?: number;
  deliveredAt?: number;
  /** Set once the gateway confirmed the cosmetics were taken back after a refund or lost dispute. */
  revokedAt?: number;
  attempts: number;
  nextAttemptAt?: number;
  lastError?: string;
};

export type CosmeticOrderPatch = {
  state?: CosmeticOrderState;
  paymentRef?: string | null;
  checkoutUrl?: string | null;
  paidAt?: number | null;
  grantStartedAt?: number | null;
  deliveredAt?: number | null;
  revokedAt?: number | null;
  attempts?: number;
  nextAttemptAt?: number | null;
  lastError?: string | null;
};

type OrderRow = {
  order_id: string; account_uid: string; product_id: string; state: string; amount_cents: number; currency: string;
  payment_ref: string | null; checkout_url: string | null; consent_at: number; consent_terms_version: string; consent_text: string;
  created_at: number; updated_at: number; paid_at: number | null; grant_started_at: number | null; delivered_at: number | null;
  revoked_at: number | null; attempts: number; next_attempt_at: number | null; last_error: string | null;
};

const PATCH_COLUMNS: Record<keyof CosmeticOrderPatch, string> = {
  state: "state", paymentRef: "payment_ref", checkoutUrl: "checkout_url", paidAt: "paid_at", grantStartedAt: "grant_started_at",
  deliveredAt: "delivered_at", revokedAt: "revoked_at", attempts: "attempts", nextAttemptAt: "next_attempt_at", lastError: "last_error"
};

const optional = <K extends string, V>(key: K, value: V | null): { [P in K]?: V } => (value === null ? {} : ({ [key]: value } as { [P in K]?: V }));

const toRecord = (row: OrderRow): CosmeticOrderRecord => {
  if (!(COSMETIC_ORDER_STATES as readonly string[]).includes(row.state)) throw new Error(`cosmetic order ${row.order_id} has unknown state ${row.state}`);
  return {
    orderId: row.order_id, accountUid: row.account_uid, productId: row.product_id, state: row.state as CosmeticOrderState,
    amountCents: row.amount_cents, currency: row.currency,
    consent: { at: row.consent_at, termsVersion: row.consent_terms_version, text: row.consent_text },
    createdAt: row.created_at, updatedAt: row.updated_at, attempts: row.attempts,
    ...optional("paymentRef", row.payment_ref), ...optional("checkoutUrl", row.checkout_url), ...optional("paidAt", row.paid_at),
    ...optional("grantStartedAt", row.grant_started_at), ...optional("deliveredAt", row.delivered_at), ...optional("revokedAt", row.revoked_at),
    ...optional("nextAttemptAt", row.next_attempt_at), ...optional("lastError", row.last_error)
  };
};

const placeholders = (count: number): string => Array.from({ length: count }, () => "?").join(", ");

export class SqliteCosmeticOrderStore {
  constructor(private readonly db: DatabaseSync) {}

  applySchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS hosted_cosmetic_orders (
        order_id TEXT PRIMARY KEY,
        account_uid TEXT NOT NULL,
        product_id TEXT NOT NULL,
        state TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        payment_ref TEXT,
        checkout_url TEXT,
        consent_at INTEGER NOT NULL,
        consent_terms_version TEXT NOT NULL,
        consent_text TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        paid_at INTEGER,
        grant_started_at INTEGER,
        delivered_at INTEGER,
        revoked_at INTEGER,
        attempts INTEGER NOT NULL DEFAULT 0,
        next_attempt_at INTEGER,
        last_error TEXT
      );
      CREATE UNIQUE INDEX IF NOT EXISTS hosted_cosmetic_orders_live_idx ON hosted_cosmetic_orders (account_uid, product_id)
        WHERE state IN ('awaiting_payment', 'paid', 'delivered');
      CREATE INDEX IF NOT EXISTS hosted_cosmetic_orders_account_idx ON hosted_cosmetic_orders (account_uid);
      CREATE INDEX IF NOT EXISTS hosted_cosmetic_orders_state_idx ON hosted_cosmetic_orders (state);
    `);
  }

  /** Throws when the account already has a live order for the product (the unique index). */
  insert(order: CosmeticOrderRecord): void {
    this.db.prepare(`
      INSERT INTO hosted_cosmetic_orders (order_id, account_uid, product_id, state, amount_cents, currency, consent_at, consent_terms_version, consent_text, created_at, updated_at, attempts)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(order.orderId, order.accountUid, order.productId, order.state, order.amountCents, order.currency,
      order.consent.at, order.consent.termsVersion, order.consent.text, order.createdAt, order.updatedAt);
  }

  get(orderId: string): CosmeticOrderRecord | undefined {
    const row = this.db.prepare(`SELECT * FROM hosted_cosmetic_orders WHERE order_id = ?`).get(orderId) as OrderRow | undefined;
    return row ? toRecord(row) : undefined;
  }

  /** Applies `patch` only while the order is in one of `fromStates`; false otherwise. */
  transition(orderId: string, fromStates: readonly CosmeticOrderState[], patch: CosmeticOrderPatch, now: number): boolean {
    const keys = Object.keys(patch) as Array<keyof CosmeticOrderPatch>;
    const sets = [...keys.map((key) => `${PATCH_COLUMNS[key]} = ?`), "updated_at = ?"].join(", ");
    const values = keys.map((key) => patch[key] ?? null);
    const result = this.db
      .prepare(`UPDATE hosted_cosmetic_orders SET ${sets} WHERE order_id = ? AND state IN (${placeholders(fromStates.length)})`)
      .run(...values, now, orderId, ...fromStates);
    return Number(result.changes) > 0;
  }

  liveOrderFor(accountUid: string, productId: string): CosmeticOrderRecord | undefined {
    const row = this.db.prepare(`SELECT * FROM hosted_cosmetic_orders WHERE account_uid = ? AND product_id = ? AND state IN (${placeholders(LIVE_COSMETIC_ORDER_STATES.length)})`)
      .get(accountUid, productId, ...LIVE_COSMETIC_ORDER_STATES) as OrderRow | undefined;
    return row ? toRecord(row) : undefined;
  }

  /** The account's orders, newest first; bounded because an account has at most one live order per product. */
  listForAccount(accountUid: string, limit = 50): CosmeticOrderRecord[] {
    return (this.db.prepare(`SELECT * FROM hosted_cosmetic_orders WHERE account_uid = ? ORDER BY created_at DESC LIMIT ?`).all(accountUid, limit) as OrderRow[]).map(toRecord);
  }

  listInStates(states: readonly CosmeticOrderState[], limit = 500): CosmeticOrderRecord[] {
    return (this.db.prepare(`SELECT * FROM hosted_cosmetic_orders WHERE state IN (${placeholders(states.length)}) ORDER BY created_at LIMIT ?`)
      .all(...states, limit) as OrderRow[]).map(toRecord);
  }

  /** Refunded or revoked orders whose cosmetics may have been handed over and are not yet taken back. */
  listToRevoke(limit = 500): CosmeticOrderRecord[] {
    return (this.db.prepare(`SELECT * FROM hosted_cosmetic_orders WHERE state IN ('refunded', 'revoked') AND grant_started_at IS NOT NULL AND revoked_at IS NULL ORDER BY updated_at LIMIT ?`)
      .all(limit) as OrderRow[]).map(toRecord);
  }

  countByState(): Record<CosmeticOrderState, number> {
    const counts = Object.fromEntries(COSMETIC_ORDER_STATES.map((state) => [state, 0])) as Record<CosmeticOrderState, number>;
    for (const row of this.db.prepare(`SELECT state, COUNT(*) AS n FROM hosted_cosmetic_orders GROUP BY state`).all() as Array<{ state: string; n: number }>) {
      if ((COSMETIC_ORDER_STATES as readonly string[]).includes(row.state)) counts[row.state as CosmeticOrderState] = Number(row.n);
    }
    return counts;
  }
}

export type CosmeticOrderStore = Pick<SqliteCosmeticOrderStore, "insert" | "get" | "transition" | "liveOrderFor" | "listForAccount" | "listInStates" | "listToRevoke" | "countByState">;
