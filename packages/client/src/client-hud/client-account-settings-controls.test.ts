// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/auth", () => ({ signOut: vi.fn(async () => undefined) }));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock("../client-account-deletion/client-account-deletion.js", () => ({ openAccountDeletion: vi.fn() }));
vi.mock("../client-account-deletion/client-account-deletion.css", () => ({}));
vi.mock("../client-guest-save/client-guest-save-panel.js", () => ({ openGuestSavePanel: vi.fn() }));

import { signOut } from "firebase/auth";
import { openGuestSavePanel } from "../client-guest-save/client-guest-save-panel.js";
import { bindAccountSettingsControls, GUEST_LOGOUT_WARNING } from "./client-account-settings-controls.js";

const clickLogout = async (isAnonymous: boolean): Promise<void> => {
  const root = document.createElement("div");
  root.innerHTML = `<button type="button" data-auth-logout>Log Out</button>`;
  bindAccountSettingsControls(root, { currentUser: { isAnonymous } } as never, {} as never, "ws://x", () => {});
  await root.querySelector<HTMLButtonElement>("[data-auth-logout]")!.onclick!({} as never);
};

describe("Log Out button", () => {
  let reload: ReturnType<typeof vi.fn>;
  const realLocation = Object.getOwnPropertyDescriptor(window, "location");
  beforeEach(() => {
    vi.mocked(signOut).mockClear();
    vi.mocked(openGuestSavePanel).mockClear();
    reload = vi.fn();
    Object.defineProperty(window, "location", { configurable: true, value: { reload } });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (realLocation) Object.defineProperty(window, "location", realLocation);
  });

  it("warns a guest that the empire will be lost and offers the save panel if they cancel", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await clickLogout(true);
    expect(confirm).toHaveBeenCalledWith(GUEST_LOGOUT_WARNING);
    expect(signOut).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(openGuestSavePanel).toHaveBeenCalledTimes(1);
  });

  it("signs a guest out once they accept the warning", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await clickLogout(true);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not warn a signed-in account", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await clickLogout(false);
    expect(confirm).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});

describe("Settings hub Save your empire button", () => {
  it("opens the guest save panel", () => {
    vi.mocked(openGuestSavePanel).mockClear();
    const root = document.createElement("div");
    root.innerHTML = `<button type="button" data-settings-guest-save>Save your empire</button>`;
    bindAccountSettingsControls(root, null, {} as never, "ws://x", () => {});
    root.querySelector<HTMLButtonElement>("[data-settings-guest-save]")!.click();
    expect(openGuestSavePanel).toHaveBeenCalledWith("badge");
  });
});

describe("Sectors button", () => {
  it("closes Settings so the Sector Map or My sectors is not hidden behind it", () => {
    // Regression (2026-12-07): "My sectors" opened below the Settings panel and the button looked dead.
    const root = document.createElement("div");
    root.innerHTML = `<button type="button" data-sector-map-open>Sectors</button>`;
    const state = { activePanel: "settings", settingsSubPage: "account" };
    const rerender = vi.fn();
    bindAccountSettingsControls(root, null, state as never, "ws://x", rerender);
    root.querySelector<HTMLButtonElement>("[data-sector-map-open]")!.click();
    expect(state.activePanel).toBeNull();
    expect(state.settingsSubPage).toBeNull();
    expect(rerender).toHaveBeenCalledTimes(1);
  });
});
