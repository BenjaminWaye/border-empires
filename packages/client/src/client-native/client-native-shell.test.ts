// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NATIVE_VIEWPORT_CONTENT, configureNativeLogin, externalNativeUrl, installNativeShell } from "./client-native-shell.js";
import { Browser } from "@capacitor/browser";

const native = vi.hoisted(() => ({ isNative: true, stateListener: undefined as ((event: { isActive: boolean }) => void) | undefined }));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => native.isNative, getPlatform: () => "ios" } }));
vi.mock("@capacitor/app", () => ({ App: {
  addListener: vi.fn(async (_name: string, callback: (event: { isActive: boolean }) => void) => {
    native.stateListener = callback;
    return { remove: vi.fn() };
  })
} }));
vi.mock("@capacitor/browser", () => ({ Browser: { open: vi.fn(async () => undefined) } }));
vi.mock("firebase/auth", () => ({ getAuth: vi.fn(), sendPasswordResetEmail: vi.fn(async () => undefined) }));

describe("native shell", () => {
  beforeEach(() => { document.body.innerHTML = ""; native.isNative = true; });
  it("opens bundled legal links at their public URLs on iOS and Android", () => {
    expect(externalNativeUrl("/privacy.html", "capacitor://localhost/index.html")).toBe("https://play.borderempires.com/privacy.html");
    expect(externalNativeUrl("/terms.html", "https://localhost/index.html")).toBe("https://play.borderempires.com/terms.html");
    expect(externalNativeUrl("/support.html", "capacitor://localhost/index.html")).toBe("https://play.borderempires.com/support.html");
    expect(externalNativeUrl("/delete-account.html", "https://localhost/index.html")).toBe("https://play.borderempires.com/delete-account.html");
    expect(externalNativeUrl("https://discord.gg/example", "capacitor://localhost/")).toBe("https://discord.gg/example");
    expect(externalNativeUrl("blob:https://localhost/123", "https://localhost/")).toBeUndefined();
  });
  it("waits for the asynchronous game mount and exposes password login only once", () => {
    expect(configureNativeLogin()).toBe(false);
    document.body.innerHTML = '<div class="auth-login-state"></div><div class="auth-legacy-controls" hidden><input id="auth-password"></div>';
    expect(configureNativeLogin()).toBe(true);
    expect(document.querySelector<HTMLElement>(".auth-legacy-controls")?.hidden).toBe(false);
    expect(document.querySelector(".auth-login-state #auth-password")).not.toBeNull();
    configureNativeLogin();
    expect(document.querySelectorAll("button")).toHaveLength(1);
  });
  it("puts password under email, marks display name as new-account only and makes reset a link", () => {
    document.body.innerHTML = '<div class="auth-login-state"><input id="auth-email"></div>'
      + '<div class="auth-legacy-controls" hidden><input id="auth-display-name" placeholder="Display name"><input id="auth-password">'
      + '<div class="auth-actions"><button id="auth-login"></button></div></div>';
    configureNativeLogin();
    expect(document.querySelector(".auth-login-state > .auth-legacy-controls")).not.toBeNull();
    const order = Array.from(document.querySelectorAll(".auth-legacy-controls > *"), (node) => node.id || node.className || node.tagName);
    expect(order).toEqual(["auth-password", "auth-display-name", "auth-actions", "native-auth-forgot", "P"]);
    const inputs = Array.from(document.querySelectorAll(".auth-legacy-controls input"), (input) => input.id);
    expect(inputs).toEqual(["auth-password", "auth-display-name"]);
    expect(document.querySelector("#auth-display-name")?.getAttribute("placeholder")).toBe("Display name (new accounts)");
    expect(document.querySelector(".native-auth-forgot")?.textContent).toBe("Forgot password?");
  });
  it("intercepts legal links and forwards native resume to existing reconnect handling", async () => {
    document.body.innerHTML = '<div class="auth-login-state"></div><div class="auth-legacy-controls"></div><a href="https://discord.gg/example">Discord</a>';
    installNativeShell();
    // Drives the iOS-only Sign in with Apple button in client-native-style.css.
    expect(document.documentElement.dataset.nativePlatform).toBe("ios");
    document.querySelector("a")?.click();
    expect(Browser.open).toHaveBeenCalledWith({ url: "https://discord.gg/example" });
    const resume = vi.fn();
    document.addEventListener("resume", resume, { once: true });
    const callback = native.stateListener;
    if (typeof callback !== "function") throw new Error("Missing native state listener");
    callback({ isActive: true });
    expect(resume).toHaveBeenCalledOnce();
  });
  it("locks page zoom in the app so a double-tap on a HUD button cannot zoom the page", () => {
    document.head.innerHTML = '<meta name="viewport" content="width=device-width, initial-scale=1.0">';
    installNativeShell();
    const content = document.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "";
    expect(content).toBe(NATIVE_VIEWPORT_CONTENT);
    expect(content).toBe("width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=contain");
    const parts = Object.fromEntries(content.split(",").map((part) => part.trim().split("=") as [string, string]));
    expect(parts["user-scalable"]).toBe("no");
    expect(parts["maximum-scale"]).toBe("1.0");
    expect(parts["minimum-scale"]).toBe("1.0");
    expect(parts["viewport-fit"]).toBe("contain");
  });
  it("leaves the web build's scalable viewport alone", () => {
    native.isNative = false;
    document.head.innerHTML = '<meta name="viewport" content="width=device-width, initial-scale=1.0">';
    installNativeShell();
    expect(document.querySelector('meta[name="viewport"]')?.getAttribute("content")).toBe("width=device-width, initial-scale=1.0");
  });
});
