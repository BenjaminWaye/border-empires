import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: {} }));

import {
  cachedNotificationPermission,
  checkNotificationPermission,
  requestNotificationPermission,
  resetNotificationPermissionCache,
  type NotificationPermissionPlugin
} from "./client-manpower-batch-notification-permission.js";

describe("notification permission cache", () => {
  beforeEach(() => resetNotificationPermissionCache());

  it("checks the OS once and serves the cached answer after", async () => {
    const plugin: NotificationPermissionPlugin = { check: vi.fn(async () => "granted" as const), request: vi.fn(async () => "granted" as const) };
    expect(cachedNotificationPermission()).toBe("unknown");
    await Promise.all([checkNotificationPermission(plugin), checkNotificationPermission(plugin)]);
    await checkNotificationPermission(plugin);
    expect(plugin.check).toHaveBeenCalledTimes(1);
    expect(cachedNotificationPermission()).toBe("granted");
  });

  it("a request made while a check runs still shows the prompt", async () => {
    const plugin: NotificationPermissionPlugin = { check: vi.fn(async () => "prompt" as const), request: vi.fn(async () => "granted" as const) };
    const checking = checkNotificationPermission(plugin);
    expect(await requestNotificationPermission(plugin)).toBe("granted");
    await checking;
    expect(plugin.request).toHaveBeenCalledTimes(1);
    expect(cachedNotificationPermission()).toBe("granted");
  });

  it("a failed native call leaves the answer unknown", async () => {
    const plugin: NotificationPermissionPlugin = { check: vi.fn(async () => { throw new Error("bridge"); }), request: vi.fn() };
    expect(await checkNotificationPermission(plugin)).toBe("unknown");
  });
});
