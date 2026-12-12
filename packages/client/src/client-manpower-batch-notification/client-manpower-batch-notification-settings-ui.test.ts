// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock("@capacitor/app", () => ({ App: { addListener: vi.fn() } }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: {} }));

import type { NotificationPermission } from "./client-manpower-batch-notification-permission.js";
import {
  bindManpowerNotificationSettingsControls,
  manpowerNotificationSettingsHtml,
  resetManpowerNotificationSettingsState,
  type ManpowerNotificationSettingsDeps
} from "./client-manpower-batch-notification-settings-ui.js";

const makeDeps = (overrides: Partial<ManpowerNotificationSettingsDeps> = {}) => {
  let enabled = true;
  let permission: NotificationPermission = "granted";
  const deps: ManpowerNotificationSettingsDeps = {
    isNative: () => true,
    enabled: () => enabled,
    setEnabled: vi.fn((next: boolean) => { enabled = next; }),
    cachedPermission: () => permission,
    checkPermission: vi.fn(async () => permission),
    requestPermission: vi.fn(async () => { permission = "granted"; return permission; }),
    ...overrides
  };
  return { deps, setPermission: (next: NotificationPermission) => { permission = next; }, setEnabled: (next: boolean) => { enabled = next; } };
};

/** Renders and binds like the HUD does on every render. */
const render = (root: HTMLElement, deps: ManpowerNotificationSettingsDeps): HTMLInputElement => {
  root.innerHTML = manpowerNotificationSettingsHtml(deps);
  bindManpowerNotificationSettingsControls(root, deps);
  return root.querySelector<HTMLInputElement>("[data-settings-manpower-batch-notification]")!;
};

const toggle = (input: HTMLInputElement, checked: boolean): void => {
  input.checked = checked;
  input.dispatchEvent(new Event("change"));
};

describe("manpower notification settings", () => {
  beforeEach(() => resetManpowerNotificationSettingsState());

  it("is not shown on the web", () => {
    expect(manpowerNotificationSettingsHtml(makeDeps({ isNative: () => false }).deps)).toBe("");
  });

  it("is on by default once the OS allows it, and off while it does not", () => {
    const { deps, setPermission } = makeDeps();
    const root = document.createElement("div");
    expect(render(root, deps).checked).toBe(true);
    setPermission("denied");
    expect(render(root, deps).checked).toBe(false);
  });

  it("reads an unknown permission once, not on every render", async () => {
    let permission: NotificationPermission = "unknown";
    const { deps } = makeDeps({
      cachedPermission: () => permission,
      checkPermission: vi.fn(async () => { permission = "denied"; return permission; })
    });
    const root = document.createElement("div");
    expect(render(root, deps).checked).toBe(true);
    await vi.waitFor(() => expect(root.querySelector<HTMLInputElement>("[data-settings-manpower-batch-notification]")!.checked).toBe(false));
    render(root, deps);
    render(root, deps);
    expect(deps.checkPermission).toHaveBeenCalledTimes(1);
  });

  it("asks for permission when turned on and keeps the result through a re-render mid-prompt", async () => {
    let answer: (value: NotificationPermission) => void = () => undefined;
    const { deps, setEnabled, setPermission } = makeDeps({ requestPermission: vi.fn(() => new Promise<NotificationPermission>((resolve) => { answer = resolve; })) });
    setEnabled(false);
    setPermission("prompt");
    const root = document.createElement("div");
    toggle(render(root, deps), true);
    // The HUD re-renders while the OS prompt is up: the new switch stays on and disabled.
    const during = render(root, deps);
    expect(during.disabled).toBe(true);
    expect(during.checked).toBe(true);
    setPermission("granted");
    answer("granted");
    await vi.waitFor(() => expect(deps.setEnabled).toHaveBeenCalledWith(true));
    const after = root.querySelector<HTMLInputElement>("[data-settings-manpower-batch-notification]")!;
    expect(after.disabled).toBe(false);
    expect(after.checked).toBe(true);
  });

  it("goes back off and keeps explaining when the player refuses, across re-renders", async () => {
    const { deps, setEnabled, setPermission } = makeDeps({ requestPermission: vi.fn(async (): Promise<NotificationPermission> => "denied") });
    setEnabled(false);
    setPermission("denied");
    const root = document.createElement("div");
    toggle(render(root, deps), true);
    await vi.waitFor(() => expect(deps.setEnabled).toHaveBeenCalledWith(false));
    const input = render(root, deps);
    expect(input.checked).toBe(false);
    expect(root.querySelector("[data-settings-manpower-batch-notification-status]")?.textContent).toContain("phone's settings");
  });

  it("turning it off needs no permission", () => {
    const { deps } = makeDeps();
    const root = document.createElement("div");
    toggle(render(root, deps), false);
    expect(deps.setEnabled).toHaveBeenCalledWith(false);
    expect(deps.requestPermission).not.toHaveBeenCalled();
    expect(render(root, deps).checked).toBe(false);
  });
});
