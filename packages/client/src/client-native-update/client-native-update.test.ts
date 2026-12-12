// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppUpdateInfo } from "@capawesome/capacitor-app-update";
import { checkForNativeUpdate, type NativeUpdateDeps } from "./client-native-update.js";

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false, getPlatform: () => "web" } }));
vi.mock("@capawesome/capacitor-app-update", () => ({
  AppUpdate: {},
  AppUpdateAvailability: { UNKNOWN: 0, UPDATE_NOT_AVAILABLE: 1, UPDATE_AVAILABLE: 2, UPDATE_IN_PROGRESS: 3 }
}));

const info = (overrides: Partial<AppUpdateInfo> = {}): AppUpdateInfo =>
  ({ currentVersionName: "1.0", currentVersionCode: "1", updateAvailability: 2, ...overrides }) as AppUpdateInfo;

const deps = (platform: string, details: Partial<AppUpdateInfo> = {}, overrides: Partial<NativeUpdateDeps> = {}): NativeUpdateDeps => ({
  platform: () => platform,
  isNative: () => true,
  getInfo: vi.fn(async () => info(details)),
  performImmediateUpdate: vi.fn(async () => ({ code: 0 })),
  openStore: vi.fn(async () => undefined),
  ...overrides
});

const click = async (selector: string): Promise<void> => {
  document.querySelector<HTMLButtonElement>(selector)!.click();
  await vi.waitFor(() => expect(document.querySelector<HTMLButtonElement>(selector)?.disabled ?? false).toBe(false));
};

describe("native update prompt", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("alerts iOS players when the App Store has a newer version and opens the listing", async () => {
    const ios = deps("ios", { availableVersionName: "1.1" });
    expect(await checkForNativeUpdate(ios)).toBe(true);
    expect(document.querySelector("#native-update-title")?.textContent).toBe("Update available");
    expect(document.querySelector("#native-update-body")?.textContent).toContain("version 1.1");
    expect(document.querySelector("#native-update-body")?.textContent).toContain("the App Store");
    await click(".native-update-now");
    expect(ios.openStore).toHaveBeenCalledWith("ios");
    expect(ios.performImmediateUpdate).not.toHaveBeenCalled();
    expect(document.querySelector(".native-update-prompt")).toBeNull();
  });

  it("uses Google Play's in-app update on Android when allowed", async () => {
    const android = deps("android", { immediateUpdateAllowed: true });
    expect(await checkForNativeUpdate(android)).toBe(true);
    expect(document.querySelector("#native-update-body")?.textContent).toContain("Google Play");
    await click(".native-update-now");
    expect(android.performImmediateUpdate).toHaveBeenCalled();
    expect(android.openStore).not.toHaveBeenCalled();
  });

  it("opens the Play listing when the in-app update is not allowed or fails", async () => {
    const notAllowed = deps("android", { immediateUpdateAllowed: false });
    await checkForNativeUpdate(notAllowed);
    await click(".native-update-now");
    expect(notAllowed.openStore).toHaveBeenCalledWith("android");
    const failing = deps("android", { immediateUpdateAllowed: true }, { performImmediateUpdate: vi.fn(async () => { throw new Error("play"); }) });
    await checkForNativeUpdate(failing);
    await click(".native-update-now");
    expect(failing.openStore).toHaveBeenCalledWith("android");
  });

  it("lets the player dismiss the alert with Later", async () => {
    await checkForNativeUpdate(deps("android"));
    document.querySelector<HTMLButtonElement>(".native-update-later")!.click();
    expect(document.querySelector(".native-update-prompt")).toBeNull();
  });

  it("keeps the alert open with a message when the store cannot open", async () => {
    await checkForNativeUpdate(deps("ios", {}, { openStore: vi.fn(async () => { throw new Error("store"); }) }));
    await click(".native-update-now");
    expect(document.querySelector("#native-update-body")?.textContent).toContain("Could not open the App Store");
  });

  it("stays silent when up to date, offline, on the web or on other platforms", async () => {
    expect(await checkForNativeUpdate(deps("android", { updateAvailability: 1 }))).toBe(false);
    expect(await checkForNativeUpdate(deps("ios", { updateAvailability: 0 }))).toBe(false);
    expect(await checkForNativeUpdate(deps("ios", {}, { getInfo: vi.fn(async () => { throw new Error("offline"); }) }))).toBe(false);
    expect(await checkForNativeUpdate(deps("android", {}, { isNative: () => false }))).toBe(false);
    expect(await checkForNativeUpdate(deps("web"))).toBe(false);
    expect(document.querySelector(".native-update-prompt")).toBeNull();
  });
});
