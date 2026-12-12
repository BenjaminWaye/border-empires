import { describe, expect, it, vi } from "vitest";

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock("@capacitor/app", () => ({ App: { addListener: vi.fn() } }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: {} }));

import { MANPOWER_BATCH_NOTIFICATION_IDS } from "./client-manpower-batch-notification-plan.js";
import {
  installManpowerBatchNotifications,
  syncManpowerBatchNotifications,
  type ManpowerNotificationDeps,
  type ManpowerNotificationState
} from "./client-manpower-batch-notification.js";

const state: ManpowerNotificationState = {
  me: "player-1",
  manpower: 0,
  manpowerCap: 1_000,
  manpowerRegenPerMinute: 1,
  nextManpowerBatchAmount: undefined,
  nextManpowerBatchAmountAt: undefined
};

const makeDeps = (overrides: Partial<ManpowerNotificationDeps> = {}) => {
  let listener: ((isActive: boolean) => void) | undefined;
  const deps = {
    isNative: () => true,
    enabled: () => true,
    permissionGranted: vi.fn(async () => true),
    schedule: vi.fn(async () => undefined),
    clear: vi.fn(async () => undefined),
    onAppStateChange: (next: (isActive: boolean) => void) => { listener = next; },
    now: () => 1_800_000_000_000,
    ...overrides
  } satisfies ManpowerNotificationDeps;
  return { deps, fire: (isActive: boolean) => listener?.(isActive) };
};

describe("syncManpowerBatchNotifications", () => {
  it("schedules the planned batches when the app goes to the background", async () => {
    const { deps } = makeDeps();
    await syncManpowerBatchNotifications(state, false, deps);
    expect(deps.clear).toHaveBeenCalledWith(MANPOWER_BATCH_NOTIFICATION_IDS);
    expect(deps.schedule).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.schedule).mock.calls[0]?.[0]).toHaveLength(5);
  });

  it("only clears when the app comes back to the foreground", async () => {
    const { deps } = makeDeps();
    await syncManpowerBatchNotifications(state, true, deps);
    expect(deps.clear).toHaveBeenCalledTimes(1);
    expect(deps.schedule).not.toHaveBeenCalled();
  });

  it("schedules nothing when switched off or the OS has not allowed notifications", async () => {
    const off = makeDeps({ enabled: () => false });
    await syncManpowerBatchNotifications(state, false, off.deps);
    expect(off.deps.schedule).not.toHaveBeenCalled();
    const denied = makeDeps({ permissionGranted: vi.fn(async () => false) });
    await syncManpowerBatchNotifications(state, false, denied.deps);
    expect(denied.deps.schedule).not.toHaveBeenCalled();
  });
});

describe("installManpowerBatchNotifications", () => {
  it("does nothing outside the native app", () => {
    const { deps } = makeDeps({ isNative: () => false });
    installManpowerBatchNotifications(state, deps);
    expect(deps.clear).not.toHaveBeenCalled();
  });

  it("clears leftovers at start, then follows app state changes in order", async () => {
    const { deps, fire } = makeDeps();
    installManpowerBatchNotifications(state, deps);
    fire(false);
    fire(true);
    await vi.waitFor(() => expect(deps.clear).toHaveBeenCalledTimes(3));
    expect(deps.schedule).toHaveBeenCalledTimes(1);
  });

  it("keeps working after a failed schedule", async () => {
    const { deps, fire } = makeDeps({ schedule: vi.fn(async () => { throw new Error("denied"); }) });
    installManpowerBatchNotifications(state, deps);
    fire(false);
    fire(false);
    await vi.waitFor(() => expect(deps.schedule).toHaveBeenCalledTimes(2));
  });
});
