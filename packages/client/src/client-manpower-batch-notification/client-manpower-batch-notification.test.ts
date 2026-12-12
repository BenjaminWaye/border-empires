import { describe, expect, it, vi } from "vitest";

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock("@capacitor/app", () => ({ App: { addListener: vi.fn() } }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: {} }));

import { MANPOWER_BATCH_NOTIFICATION_IDS, type PlannedManpowerNotification } from "./client-manpower-batch-notification-plan.js";
import type { NotificationPermission } from "./client-manpower-batch-notification-permission.js";
import {
  installManpowerBatchNotifications,
  maybeAutoAskPermission,
  syncManpowerBatchNotifications,
  type ManpowerNotificationDeps,
  type ManpowerNotificationState
} from "./client-manpower-batch-notification.js";

const NOW = 1_800_000_000_000;
const makeState = (overrides: Partial<ManpowerNotificationState> = {}): ManpowerNotificationState => ({
  me: "player-1",
  manpower: 0,
  manpowerCap: 1_000,
  manpowerRegenPerMinute: 1,
  nextManpowerBatchAmount: undefined,
  nextManpowerBatchAmountAt: undefined,
  manpowerSyncedAt: NOW,
  developmentQueue: [],
  ...overrides
});

const makeDeps = (overrides: Partial<ManpowerNotificationDeps> = {}) => {
  let listener: ((isActive: boolean) => void) | undefined;
  let tick: (() => void) | undefined;
  const schedule = vi.fn(async (_planned: readonly PlannedManpowerNotification[]) => undefined);
  const deps: ManpowerNotificationDeps = {
    isNative: () => true,
    enabled: () => true,
    permission: vi.fn(async (): Promise<NotificationPermission> => "granted"),
    refreshPermission: vi.fn(async (): Promise<NotificationPermission> => "granted"),
    requestPermission: vi.fn(async (): Promise<NotificationPermission> => "granted"),
    autoAskDone: () => true,
    markAutoAskDone: vi.fn(),
    schedule,
    cancel: vi.fn(async () => undefined),
    removeDelivered: vi.fn(async () => undefined),
    onAppStateChange: (next) => { listener = next; },
    every: vi.fn((run: () => void) => { tick = run; return vi.fn(); }),
    now: () => NOW,
    warn: vi.fn(),
    ...overrides
  };
  return { deps, schedule, fire: (isActive: boolean) => listener?.(isActive), tick: () => tick?.() };
};

describe("syncManpowerBatchNotifications", () => {
  it("schedules first when the app goes to the background, then cancels only the ids it no longer uses", async () => {
    const { deps, schedule } = makeDeps();
    await syncManpowerBatchNotifications(makeState(), false, deps);
    expect(schedule).toHaveBeenCalledTimes(1);
    const planned = schedule.mock.calls[0]?.[0] ?? [];
    expect(planned).toHaveLength(5);
    expect(deps.cancel).toHaveBeenCalledWith([MANPOWER_BATCH_NOTIFICATION_IDS[5]]);
    expect(deps.removeDelivered).not.toHaveBeenCalled();
  });

  it("clears pending and delivered ones when the app comes back", async () => {
    const { deps, schedule } = makeDeps();
    await syncManpowerBatchNotifications(makeState(), true, deps);
    expect(deps.cancel).toHaveBeenCalledWith(MANPOWER_BATCH_NOTIFICATION_IDS);
    expect(deps.removeDelivered).toHaveBeenCalledWith(MANPOWER_BATCH_NOTIFICATION_IDS);
    expect(deps.refreshPermission).toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });

  it("schedules nothing (and cancels all) when switched off or the OS has not allowed notifications", async () => {
    for (const overrides of [{ enabled: () => false }, { permission: vi.fn(async (): Promise<NotificationPermission> => "denied") }]) {
      const { deps, schedule } = makeDeps(overrides);
      await syncManpowerBatchNotifications(makeState(), false, deps);
      expect(schedule).not.toHaveBeenCalled();
      expect(deps.cancel).toHaveBeenCalledWith(MANPOWER_BATCH_NOTIFICATION_IDS);
    }
  });

  it("does not replay batches that landed while the pool was stale (quick resume, no PLAYER_UPDATE yet)", async () => {
    const { deps, schedule } = makeDeps();
    // Last synced at 200/1000 a day ago; the pool has filled since, so there is nothing to announce.
    await syncManpowerBatchNotifications(makeState({ manpower: 200, manpowerSyncedAt: NOW - 24 * 60 * 60 * 1000 }), false, deps);
    expect(schedule).not.toHaveBeenCalled();
  });

  it("hedges when queued orders will take the batches", async () => {
    const { deps, schedule } = makeDeps();
    await syncManpowerBatchNotifications(makeState({ manpower: 990, developmentQueue: [{} as ManpowerNotificationState["developmentQueue"][number]] }), false, deps);
    const planned = schedule.mock.calls[0]?.[0] ?? [];
    expect(planned.every((item) => item.title === "Manpower arrived")).toBe(true);
  });
});

describe("maybeAutoAskPermission", () => {
  it("waits for the player to reach a game, then asks once", async () => {
    const { deps } = makeDeps({ autoAskDone: () => false, permission: vi.fn(async (): Promise<NotificationPermission> => "prompt") });
    expect(await maybeAutoAskPermission({ me: "" }, deps)).toBe(false);
    expect(deps.requestPermission).not.toHaveBeenCalled();
    expect(await maybeAutoAskPermission({ me: "player-1" }, deps)).toBe(true);
    expect(deps.markAutoAskDone).toHaveBeenCalled();
    expect(deps.requestPermission).toHaveBeenCalledTimes(1);
  });

  it("does not show a prompt when the OS already answered, or after the first time", async () => {
    const answered = makeDeps({ autoAskDone: () => false, permission: vi.fn(async (): Promise<NotificationPermission> => "denied") });
    expect(await maybeAutoAskPermission({ me: "player-1" }, answered.deps)).toBe(true);
    expect(answered.deps.requestPermission).not.toHaveBeenCalled();
    const done = makeDeps({ autoAskDone: () => true });
    expect(await maybeAutoAskPermission({ me: "player-1" }, done.deps)).toBe(true);
    expect(done.deps.permission).not.toHaveBeenCalled();
  });
});

describe("installManpowerBatchNotifications", () => {
  it("does nothing outside the native app", () => {
    const { deps } = makeDeps({ isNative: () => false });
    installManpowerBatchNotifications(makeState(), deps);
    expect(deps.cancel).not.toHaveBeenCalled();
    expect(deps.every).not.toHaveBeenCalled();
  });

  it("clears leftovers at start, then follows app state changes in order", async () => {
    const { deps, schedule, fire } = makeDeps();
    installManpowerBatchNotifications(makeState(), deps);
    fire(false);
    fire(true);
    await vi.waitFor(() => expect(deps.removeDelivered).toHaveBeenCalledTimes(2));
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it("logs and keeps working after a failed native call", async () => {
    const { deps, schedule, fire } = makeDeps({ cancel: vi.fn(async () => { throw new Error("bridge"); }) });
    installManpowerBatchNotifications(makeState(), deps);
    fire(false);
    fire(false);
    await vi.waitFor(() => expect(schedule).toHaveBeenCalledTimes(2));
    expect(deps.warn).toHaveBeenCalled();
  });

  it("asks for permission once the player is in a game", async () => {
    const state = makeState({ me: "" });
    const { deps, tick } = makeDeps({ autoAskDone: () => false, permission: vi.fn(async (): Promise<NotificationPermission> => "prompt") });
    installManpowerBatchNotifications(state, deps);
    tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(deps.requestPermission).not.toHaveBeenCalled();
    state.me = "player-1";
    tick();
    await vi.waitFor(() => expect(deps.requestPermission).toHaveBeenCalledTimes(1));
  });
});
