// Hosting under subscriptions (docs/hosting-subscriptions-plan.md §2): the
// gate on hosting, joining and entering, the server cap, and five players in
// three days.
import { describe, expect, it } from "vitest";

import { account, CONSENT, createHostingHarness, DAY } from "../hosting-test-support.js";
import { createHostingService } from "../hosting-service/hosting-service.js";

const STANDARD = { mapStyle: "continents", mapSize: "standard" } as const;

const harness = async () => {
  const h = await createHostingHarness({ subscriptionsEnabled: true });
  /** Hosts a sector with no checkout and lets the reconciler open it. */
  const host = async (uid: string, visibility: "open" | "private" = "private"): Promise<string> => {
    const result = await h.service.createOrder(account(uid), STANDARD, undefined, visibility);
    if (!result.ok) throw new Error(`host failed: ${result.code}`);
    await h.reconciler.runOnce();
    h.servers.healthy.add(`${result.sector.sectorId}.sectors.invalid`);
    await h.reconciler.runOnce();
    return result.sector.sectorId;
  };
  return { h, host };
};

describe("hosting with subscriptions", () => {
  it("hosts without a checkout: the sector goes straight to creating, unpaid and with no purchase to confirm or withdraw from", async () => {
    const { h, host } = await harness();
    expect(await h.service.createOrder(account("host"), STANDARD, undefined)).toMatchObject({ ok: false, code: "SUBSCRIPTION_REQUIRED" });
    h.subscribe("host");
    const made = await h.service.createOrder(account("host"), STANDARD, undefined);
    expect(made).toMatchObject({ ok: true, sector: { state: "creating", role: "host", canWithdraw: false } });
    if (!made.ok) return;
    expect(h.store.getSector(made.sector.sectorId)).toMatchObject({ amountCents: 0, paidAt: h.clock.now });
    expect(h.store.getSector(made.sector.sectorId)?.paymentRef).toBeUndefined();
    expect(h.payment.statuses.size).toBe(0);
    expect(await h.service.createOrder(account("host"), STANDARD, undefined)).toMatchObject({ ok: false, code: "ALREADY_HOSTING" });
    await h.reconciler.runOnce();
    h.servers.healthy.add(`${made.sector.sectorId}.sectors.invalid`);
    await h.reconciler.runOnce();
    expect(h.store.getSector(made.sector.sectorId)?.state).toBe("open");
    await h.mailer.runOnce();
    expect(h.mail.sent.map((m) => m.subject)).not.toContain("Your hosted sector order is confirmed");
    // The host's slot frees once the sector is no longer live.
    h.store.transitionSector(made.sector.sectorId, ["open"], { state: "ended", endedAt: h.clock.now }, h.clock.now);
    expect(await host("host")).toMatch(/^s-/);
  });

  it("refuses split funding, which would host without a subscription", async () => {
    const { h } = await harness();
    h.subscribe("host");
    expect(h.service.openFundingBar(account("host"), STANDARD)).toMatchObject({ ok: false, code: "SALES_CLOSED" });
  });

  it("runs one live server per two active subscriptions, rounded up (owner, 2026-12-11)", async () => {
    const { h, host } = await harness();
    // A lone subscriber can open the first sector.
    h.subscribe("a");
    await host("a");
    // Two subscriptions pay for one server: b cannot open a second.
    h.subscribe("b");
    expect(await h.service.createOrder(account("b"), STANDARD, undefined)).toMatchObject({ ok: false, code: "HOSTING_FULL", message: "Every hosting slot is in use. Try again later." });
    expect(h.subscriptions.view(account("b")).hostingFull).toBe(true);
    // A third subscription opens a second slot.
    h.subscribe("c");
    expect((await h.service.createOrder(account("b"), STANDARD, undefined)).ok).toBe(true);
    // a lapses: 2 active, 1 slot, 2 live.
    h.subscriptionStore.applyChange({ accountUid: "a", customerId: "cus-a", subscriptionId: "sub-a", status: "canceled", cancelAtPeriodEnd: false, eventAt: h.clock.now + 1 }, h.clock.now);
    expect(await h.service.createOrder(account("c"), STANDARD, undefined)).toMatchObject({ ok: false, code: "HOSTING_FULL" });
    // Running sectors are not stopped when subscriptions fall below them.
    await h.reconciler.runOnce();
    expect(h.store.countSectorsByState().open).toBe(1);
  });

  it("needs an active subscription to enter, for the host too", async () => {
    const { h, host } = await harness();
    h.subscribe("host");
    const sectorId = await host("host");
    expect((await h.service.issueTicket(account("host"), sectorId)).ok).toBe(true);
    h.clock.now += 31 * DAY;
    expect(await h.service.issueTicket(account("host"), sectorId)).toMatchObject({ ok: false, code: "SUBSCRIPTION_REQUIRED" });
  });

  it("needs an active subscription to accept an invite", async () => {
    const { h, host } = await harness();
    h.subscribe("host");
    const sectorId = await host("host");
    const invite = h.service.createInvite(account("host"), sectorId);
    if (!invite.ok) throw new Error(invite.code);
    expect(h.service.acceptInvite(account("friend"), invite.invite.code)).toMatchObject({ ok: false, code: "SUBSCRIPTION_REQUIRED" });
    expect(h.store.countMembers(sectorId)).toBe(1);
    h.subscribe("friend");
    expect(h.service.acceptInvite(account("friend"), invite.invite.code)).toMatchObject({ ok: true, sector: { role: "member", members: 2 } });
  });

  it("lets a subscriber join an open sector by entering it, and nobody else", async () => {
    const { h, host } = await harness();
    h.subscribe("host");
    const open = await host("host", "open");
    expect(await h.service.issueTicket(account("walker"), open)).toMatchObject({ ok: false, code: "SUBSCRIPTION_REQUIRED" });
    expect(await h.service.issueTicket(account("guest", { isGuest: true }), open)).toMatchObject({ ok: false, code: "ACCOUNT_REQUIRED" });
    expect(h.store.countMembers(open)).toBe(1);
    h.subscribe("walker");
    expect(await h.service.issueTicket(account("walker"), open)).toMatchObject({ ok: true, wsUrl: `wss://${open}.sectors.invalid/ws` });
    expect(h.store.getMember(open, "walker")?.role).toBe("member");
    // A private sector stays members only.
    h.subscribe("other");
    const closed = await host("other");
    expect(await h.service.issueTicket(account("walker"), closed)).toMatchObject({ ok: false, code: "NOT_MEMBER" });
  });

  it("makes nobody a member when their ticket cannot be signed", async () => {
    const { h, host } = await harness();
    h.subscribe("host");
    const open = await host("host", "open");
    h.subscribe("walker");
    const failingSigner = createHostingService({
      store: h.store, payment: h.payment, alert: () => undefined, config: h.config, now: () => h.clock.now, newId: (length) => "x".repeat(length),
      subscriptions: h.subscriptions.gate, signTicket: async () => { throw new Error("signing key unavailable"); }
    });
    await expect(failingSigner.issueTicket(account("walker"), open)).rejects.toThrow("signing key unavailable");
    expect(h.store.getMember(open, "walker")).toBeUndefined();
    expect(h.store.countMembers(open)).toBe(1);
  });

  it("makes an open sector's server ask for tickets, so everyone in it must subscribe", async () => {
    const { h, host } = await harness();
    h.subscribe("host");
    const sectorId = await host("host", "open");
    expect(h.servers.createdVisibility.get(sectorId)).toBe("private");
    expect(h.store.getSector(sectorId)?.visibility).toBe("open");
    // Without subscriptions an open server still lets anyone land.
    const before = await createHostingHarness();
    const old = await before.service.createOrder(account("host"), STANDARD, CONSENT, "open");
    if (!old.ok) throw new Error(old.code);
    await before.service.handlePaymentEvent({ eventId: "evt-paid", kind: "paid", sectorId: old.sector.sectorId });
    await before.reconciler.runOnce();
    expect(before.servers.createdVisibility.get(old.sector.sectorId)).toBe("open");
  });

  it("gives up a sector whose server cannot be made, without a refund, freeing its slot", async () => {
    const { h } = await harness();
    h.subscribe("host");
    h.servers.failCreates = true;
    const made = await h.service.createOrder(account("host"), STANDARD, undefined);
    if (!made.ok) throw new Error(made.code);
    h.clock.now += h.config.refundAfterMs;
    await h.reconciler.runOnce();
    expect(h.store.getSector(made.sector.sectorId)?.state).toBe("cancelled");
    expect(h.payment.refunded).toEqual([]);
    expect(h.alerts.map((alert) => alert.kind)).not.toContain("sector_refunded_automatically");
  });
});

describe("five players in three days", () => {
  const fill = (h: Awaited<ReturnType<typeof createHostingHarness>>, sectorId: string, count: number): void => {
    for (let i = 0; i < count; i += 1) {
      h.subscribe(`p${i}`);
      h.store.addMember({ sectorId, accountUid: `p${i}`, role: "member", joinedAt: h.clock.now });
    }
  };

  it("closes an open sector with fewer than five members three days after it opened, emails them, and frees its star", async () => {
    const { h, host } = await harness();
    h.subscribe("host");
    const sectorId = await host("host", "open");
    fill(h, sectorId, 3);
    h.clock.now += 3 * DAY - 1;
    await h.reconciler.runOnce();
    expect(h.store.getSector(sectorId)?.state).toBe("open");
    h.clock.now += 1;
    await h.reconciler.runOnce();
    const closed = h.store.getSector(sectorId);
    expect(closed).toMatchObject({ state: "deleted" });
    expect(closed?.serverRef).toBeUndefined();
    expect(h.servers.servers.size).toBe(0);
    expect(h.store.heldGalaxyStars()).not.toContain(closed?.starIndex);
    expect(h.alerts.find((alert) => alert.kind === "sector_closed_underfilled")?.details).toEqual({ sectorId, members: 4, minMembers: 5 });
    const notices = h.mail.sent.filter((m) => m.subject.includes("not enough players"));
    expect(notices.map((m) => m.to).sort()).toEqual(["host@example.test", "p0@example.test", "p1@example.test", "p2@example.test"]);
    // The host may host again at once.
    expect((await h.service.createOrder(account("host"), STANDARD, undefined)).ok).toBe(true);
  });

  it("keeps a sector that reached five members, and applies only with subscriptions on", async () => {
    const { h, host } = await harness();
    h.subscribe("host");
    const full = await host("host");
    fill(h, full, 4);
    h.clock.now += 4 * DAY;
    await h.reconciler.runOnce();
    expect(h.store.getSector(full)?.state).toBe("open");

    const off = await createHostingHarness();
    const sectorId = await off.openSector("solo");
    off.clock.now += 4 * DAY;
    await off.reconciler.runOnce();
    expect(off.store.getSector(sectorId)?.state).toBe("open");
  });

  it("emails members only once the server is deleted, and only once", async () => {
    const { h, host } = await harness();
    h.subscribe("host");
    const sectorId = await host("host", "open");
    h.clock.now += 3 * DAY;
    h.servers.failDeletes = true;
    await h.reconciler.runOnce();
    await h.reconciler.runOnce();
    expect(h.store.getSector(sectorId)?.state).toBe("open");
    const notices = () => h.mail.sent.filter((m) => m.subject.includes("not enough players"));
    expect(notices()).toEqual([]);
    expect(h.alerts.map((alert) => alert.kind)).not.toContain("sector_closed_underfilled");
    h.servers.failDeletes = false;
    await h.reconciler.runOnce();
    await h.reconciler.runOnce();
    expect(h.store.getSector(sectorId)?.state).toBe("deleted");
    expect(notices().map((m) => m.to)).toEqual(["host@example.test"]);
  });

  it("does not close a sector whose contest has ended, but does close an unreachable one", async () => {
    const { h, host } = await harness();
    // Three subscriptions: two hosting slots (one per two, rounded up).
    h.subscribe("a");
    h.subscribe("b");
    h.subscribe("x");
    const ended = await host("a");
    const quiet = await host("b");
    h.clock.now += 3 * DAY;
    h.servers.ended.add(`${ended}.sectors.invalid`);
    await h.reconciler.runOnce();
    expect(h.store.getSector(ended)?.state).toBe("ended");
    expect(h.store.getSector(quiet)?.state).toBe("deleted");

    const { h: down, host: hostDown } = await harness();
    down.subscribe("c");
    const sectorId = await hostDown("c");
    down.clock.now += 3 * DAY;
    down.servers.failStatus = true;
    await down.reconciler.runOnce();
    expect(down.store.getSector(sectorId)?.state).toBe("deleted");
  });

  it("uses the configured period and player count", async () => {
    const h = await createHostingHarness({ subscriptionsEnabled: true, underfillCloseAfterMs: DAY, underfillMinMembers: 2 });
    h.subscribe("host");
    const made = await h.service.createOrder(account("host"), STANDARD, undefined);
    if (!made.ok) throw new Error(made.code);
    await h.reconciler.runOnce();
    h.servers.healthy.add(`${made.sector.sectorId}.sectors.invalid`);
    await h.reconciler.runOnce();
    h.clock.now += DAY;
    await h.reconciler.runOnce();
    expect(h.store.getSector(made.sector.sectorId)?.state).toBe("deleted");
  });
});
