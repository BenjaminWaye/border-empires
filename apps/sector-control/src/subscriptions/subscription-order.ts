// Hosting with a subscription (docs/hosting-subscriptions-plan.md §2,
// "Hosting"): no checkout. The order goes straight to "creating" and the
// reconciler makes the server as for a paid order. Called by
// hosting-service.ts after the account checks every order shares.
import type { HostedSectorOptions, HostedSectorVisibility } from "@border-empires/shared";

import { claimGalaxyStar, STAR_TAKEN_MESSAGE } from "../galaxy-stars/galaxy-star-claim.js";
import type { HostingErrorCode } from "../hosting-service/hosting-service.js";
import type { HostingStore, SectorRecord } from "../hosting-store/hosting-store.js";
import { HOSTING_FULL_MESSAGE, SUBSCRIPTION_REQUIRED_MESSAGE, type SubscriptionGate } from "./subscription-service.js";

type Fail = { ok: false; code: HostingErrorCode; message: string };
const fail = (code: HostingErrorCode, message: string): Fail => ({ ok: false, code, message });

/**
 * No awaits between the slot count and the insert, so two hosts cannot both
 * take the last slot. The sector carries no payment and no consent: there was
 * no purchase, so no order confirmation or withdrawal applies to it. It is
 * marked `billing: "subscription"`, which is what puts it under the
 * subscription rules (SectorRecord.billing), not the config of the day.
 */
export const createSubscriptionOrder = (
  deps: { store: HostingStore; gate: SubscriptionGate | undefined; now: () => number; newId: (length: number) => string },
  accountUid: string,
  options: HostedSectorOptions,
  visibility: HostedSectorVisibility,
  starIndex: number | undefined
): { ok: true; sector: SectorRecord } | Fail => {
  const { store, gate } = deps;
  // Without a gate nobody counts as subscribed: closed, never open.
  if (!gate?.isActive(accountUid)) return fail("SUBSCRIPTION_REQUIRED", SUBSCRIPTION_REQUIRED_MESSAGE);
  if (store.liveSectorForHost(accountUid)) return fail("ALREADY_HOSTING", "You already have a hosted sector running.");
  if (!gate.hasFreeSlot()) return fail("HOSTING_FULL", HOSTING_FULL_MESSAGE);
  const now = deps.now();
  const sectorId = `s-${deps.newId(10)}`;
  const star = claimGalaxyStar(store, starIndex, sectorId);
  if (star === undefined) return fail("STAR_TAKEN", STAR_TAKEN_MESSAGE);
  store.insertSector({
    sectorId, hostUid: accountUid, options, state: "creating", amountCents: 0, currency: "usd",
    createdAt: now, updatedAt: now, paidAt: now, createAttempts: 0, billing: "subscription",
    ...(visibility === "open" ? { visibility: "open" as const } : {}),
    starIndex: star
  });
  store.addMember({ sectorId, accountUid, role: "host", joinedAt: now });
  const sector = store.getSector(sectorId);
  if (!sector) throw new Error(`sector ${sectorId} vanished after insert`);
  return { ok: true, sector };
};
