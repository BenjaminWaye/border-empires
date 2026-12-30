// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ native: true, platform: "android", minimizeApp: vi.fn(() => Promise.resolve()) }));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => phone.native, getPlatform: () => phone.platform } }));
vi.mock("@capacitor/app", () => ({ App: { minimizeApp: phone.minimizeApp } }));
const { closeGame, closeKind } = await import("./client-close-game.js");

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it("knows what each platform lets the game close", () => {
  expect(closeKind()).toBe("app");
  phone.platform = "ios";
  expect(closeKind()).toBe("swipe");
  phone.native = false;
  expect(closeKind()).toBe("tab");
});

it("leaves the Android app for the home screen, and asks a browser to close the tab", () => {
  vi.useFakeTimers();
  const close = vi.spyOn(window, "close").mockImplementation(() => undefined);
  const blocked = vi.fn();
  phone.native = true;
  closeGame(blocked);
  vi.advanceTimersByTime(1_000);
  expect(phone.minimizeApp).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  expect(blocked).not.toHaveBeenCalled();
  phone.native = false;
  closeGame(blocked);
  expect(close).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(1_000);
  expect(blocked).toHaveBeenCalledOnce();
});
