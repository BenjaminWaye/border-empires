// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock("@capacitor/app", () => ({ App: { addListener: vi.fn() } }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: {} }));

import {
  bindManpowerNotificationSettingsControls,
  manpowerNotificationSettingsHtml,
  type ManpowerNotificationSettingsDeps
} from "./client-manpower-batch-notification-settings-ui.js";

const makeDeps = (overrides: Partial<ManpowerNotificationSettingsDeps> = {}) => ({
  isNative: () => true,
  enabled: () => true,
  setEnabled: vi.fn(),
  permissionGranted: vi.fn(async () => true),
  requestPermission: vi.fn(async () => true),
  ...overrides
}) satisfies ManpowerNotificationSettingsDeps;

const mount = (deps: ManpowerNotificationSettingsDeps): { root: HTMLElement; input: HTMLInputElement } => {
  const root = document.createElement("div");
  root.innerHTML = manpowerNotificationSettingsHtml(deps);
  bindManpowerNotificationSettingsControls(root, deps);
  return { root, input: root.querySelector<HTMLInputElement>("[data-settings-manpower-batch-notification]")! };
};

const toggle = (input: HTMLInputElement, checked: boolean): void => {
  input.checked = checked;
  input.dispatchEvent(new Event("change"));
};

describe("manpower notification settings", () => {
  it("is not shown on the web", () => {
    expect(manpowerNotificationSettingsHtml(makeDeps({ isNative: () => false }))).toBe("");
  });

  it("shows the switch off while the OS has not allowed notifications", async () => {
    const { input } = mount(makeDeps({ permissionGranted: vi.fn(async () => false) }));
    await vi.waitFor(() => expect(input.checked).toBe(false));
  });

  it("asks for permission when turned on and saves the answer", async () => {
    const deps = makeDeps({ enabled: () => false });
    const { input } = mount(deps);
    toggle(input, true);
    await vi.waitFor(() => expect(deps.setEnabled).toHaveBeenCalledWith(true));
    expect(deps.requestPermission).toHaveBeenCalledTimes(1);
    expect(input.checked).toBe(true);
  });

  it("goes back off and explains when the player refuses", async () => {
    const deps = makeDeps({ enabled: () => false, requestPermission: vi.fn(async () => false) });
    const { root, input } = mount(deps);
    toggle(input, true);
    await vi.waitFor(() => expect(deps.setEnabled).toHaveBeenCalledWith(false));
    expect(input.checked).toBe(false);
    expect(root.querySelector("[data-settings-manpower-batch-notification-status]")?.textContent).toContain("phone's settings");
  });

  it("turning it off needs no permission", () => {
    const deps = makeDeps();
    const { input } = mount(deps);
    toggle(input, false);
    expect(deps.setEnabled).toHaveBeenCalledWith(false);
    expect(deps.requestPermission).not.toHaveBeenCalled();
  });
});
