// Sectors bought before subscriptions were switched on keep the rules they
// were bought under (docs/hosting-subscriptions-plan.md §2): only a sector
// marked billing "subscription" is closed for want of players, needs its
// members to subscribe, gets a ticket-only server, or is given up unrefunded.
import { describe, expect, it } from "vitest";

import { account, CONSENT, createHostingHarness, DAY } from "../hosting-test-support.js";

const STANDARD = { mapStyle: "continents", mapSize: "standard" } as const;

describe("sectors made before subscriptions were switched on", () => {
  it("are not closed by the five-players rule", async () => {
    const h = await createHostingHarness();
    const sectorId = await h.openSector("solo");
    h.config.subscriptionsEnabled = true;
    h.clock.now += 4 * DAY;
    await h.reconciler.runOnce();
    expect(h.store.getSector(sectorId)?.state).toBe("open");
  });

  it("let their members in without a subscription", async () => {
    const h = await createHostingHarness();
    const sectorId = await h.openSector("host");
    h.store.addMember({ sectorId, accountUid: "friend", role: "member", joinedAt: h.clock.now });
    const invite = h.service.createInvite(account("host"), sectorId);
    if (!invite.ok) throw new Error(invite.code);
    h.config.subscriptionsEnabled = true;
    expect(await h.service.issueTicket(account("friend"), sectorId)).toMatchObject({ ok: true });
    expect(await h.service.issueTicket(account("host"), sectorId)).toMatchObject({ ok: true });
    expect(h.service.acceptInvite(account("late"), invite.invite.code)).toMatchObject({ ok: true, sector: { role: "member" } });
  });

  it("keep an open server when it is made after the switch, and are not joined through a ticket", async () => {
    const h = await createHostingHarness();
    const made = await h.service.createOrder(account("host"), STANDARD, CONSENT, "open");
    if (!made.ok) throw new Error(made.code);
    const { sectorId } = made.sector;
    await h.service.handlePaymentEvent({ eventId: "evt-paid", kind: "paid", sectorId });
    expect(h.store.getSector(sectorId)?.state).toBe("creating");
    h.config.subscriptionsEnabled = true;
    await h.reconciler.runOnce();
    expect(h.servers.createdVisibility.get(sectorId)).toBe("open");
    h.servers.healthy.add(`${sectorId}.sectors.invalid`);
    await h.reconciler.runOnce();
    // Anyone lands on its ticketless server directly: the hosting service makes nobody a member.
    expect(await h.service.issueTicket(account("walker"), sectorId)).toMatchObject({ ok: false, code: "NOT_MEMBER" });
    expect(h.store.getMember(sectorId, "walker")).toBeUndefined();
  });

  it("are refunded, not given up, when their server cannot be made", async () => {
    const h = await createHostingHarness();
    h.servers.failCreates = true;
    const sectorId = await h.order("host");
    await h.service.handlePaymentEvent({ eventId: "evt-paid", kind: "paid", sectorId });
    h.config.subscriptionsEnabled = true;
    h.clock.now += h.config.refundAfterMs;
    await h.reconciler.runOnce();
    expect(h.store.getSector(sectorId)?.state).toBe("refunded");
    expect(h.payment.refunded).toEqual([`fake-pay-${sectorId}`]);
  });

  it("are told apart by the marker a subscription sector carries", async () => {
    const h = await createHostingHarness({ subscriptionsEnabled: true });
    h.subscribe("host");
    const made = await h.service.createOrder(account("host"), STANDARD, undefined);
    if (!made.ok) throw new Error(made.code);
    expect(h.store.getSector(made.sector.sectorId)?.billing).toBe("subscription");
    const before = await createHostingHarness();
    expect(before.store.getSector(await before.order("host"))?.billing).toBeUndefined();
  });
});
