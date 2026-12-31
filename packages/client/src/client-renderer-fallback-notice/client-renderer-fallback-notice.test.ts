// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TWO_D_NOTICE_AUTO_DISMISS_MS,
  resetRendererFallbackNotice,
  showRendererFallbackNotice,
  showTwoDimensionalModeNotice,
  stepTwoDimensionalNoticeAside
} from "./client-renderer-fallback-notice.js";

const noticeText = (): string => document.body.textContent ?? "";

describe("2D mode notice", () => {
  beforeEach(() => {
    resetRendererFallbackNotice();
    document.body.innerHTML = "";
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("tells the player they are on 2D and where to switch back", () => {
    showTwoDimensionalModeNotice({ onSwitchTo3D: () => undefined });
    expect(noticeText()).toContain("You're playing on the 2D map");
    expect(noticeText()).toContain("Settings → Gameplay → Map Renderer");
  });

  // UI review 2026-11-30: on phones the notice sat on the guide's first card until closed.
  describe("auto-dismiss", () => {
    const notice = (): HTMLElement | null => document.getElementById("be-renderer-fallback-notice");
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("goes away on its own after the visible countdown", () => {
      showTwoDimensionalModeNotice({ onSwitchTo3D: () => undefined });
      expect(notice()?.getAttribute("role")).toBe("status");
      vi.advanceTimersByTime(TWO_D_NOTICE_AUTO_DISMISS_MS - 1);
      expect(notice()).not.toBeNull();
      vi.advanceTimersByTime(1);
      expect(notice()).toBeNull();
    });

    it("pauses under a pointer or focus and restarts the full count on leave", () => {
      showTwoDimensionalModeNotice({ onSwitchTo3D: () => undefined });
      notice()?.dispatchEvent(new Event("pointerenter"));
      vi.advanceTimersByTime(TWO_D_NOTICE_AUTO_DISMISS_MS * 2);
      expect(notice()).not.toBeNull();
      notice()?.dispatchEvent(new Event("pointerleave"));
      notice()?.dispatchEvent(new Event("focusin"));
      vi.advanceTimersByTime(TWO_D_NOTICE_AUTO_DISMISS_MS * 2);
      expect(notice()).not.toBeNull();
      notice()?.dispatchEvent(new Event("focusout"));
      vi.advanceTimersByTime(TWO_D_NOTICE_AUTO_DISMISS_MS);
      expect(notice()).toBeNull();
    });

    // Seen on a phone 2026-12-31: it mounted just before the Chronicle opened and lay over its title.
    it("steps aside while something else is open, and comes back for its full time", () => {
      showTwoDimensionalModeNotice({ onSwitchTo3D: () => undefined });
      vi.advanceTimersByTime(TWO_D_NOTICE_AUTO_DISMISS_MS - 1);
      stepTwoDimensionalNoticeAside(true);
      expect(notice()?.style.display).toBe("none");
      vi.advanceTimersByTime(TWO_D_NOTICE_AUTO_DISMISS_MS * 2);
      stepTwoDimensionalNoticeAside(false);
      expect(notice()?.style.display).toBe("");
      vi.advanceTimersByTime(TWO_D_NOTICE_AUTO_DISMISS_MS - 1);
      expect(notice()).not.toBeNull();
      vi.advanceTimersByTime(1);
      expect(notice()).toBeNull();
    });

    it("does not count down while the page is hidden", () => {
      let visibility: DocumentVisibilityState = "hidden";
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
      try {
        showTwoDimensionalModeNotice({ onSwitchTo3D: () => undefined });
        vi.advanceTimersByTime(TWO_D_NOTICE_AUTO_DISMISS_MS * 2);
        expect(notice()).not.toBeNull();
        visibility = "visible";
        document.dispatchEvent(new Event("visibilitychange"));
        vi.advanceTimersByTime(TWO_D_NOTICE_AUTO_DISMISS_MS);
        expect(notice()).toBeNull();
      } finally {
        delete (document as { visibilityState?: unknown }).visibilityState;
      }
    });
  });

  it("keeps a 3D failure banner up: it carries the reason", () => {
    vi.useFakeTimers();
    try {
      showRendererFallbackNotice("WebGL context lost");
      vi.advanceTimersByTime(TWO_D_NOTICE_AUTO_DISMISS_MS * 2);
      expect(noticeText()).toContain("WebGL context lost");
    } finally {
      vi.useRealTimers();
    }
  });

  it("its button switches to 3D", () => {
    const onSwitchTo3D = vi.fn();
    showTwoDimensionalModeNotice({ onSwitchTo3D });
    document.getElementById("be-renderer-fallback-notice-retry")?.click();
    expect(onSwitchTo3D).toHaveBeenCalledTimes(1);
  });

  it("shows once per device, also on the next visit (fast playtest run 14, pt-oldphone)", () => {
    showTwoDimensionalModeNotice({ onSwitchTo3D: () => undefined });
    document.getElementById("be-renderer-fallback-notice-close")?.click();
    window.sessionStorage.clear();
    resetRendererFallbackNotice(); // a fresh page load resets the in-memory latch
    showTwoDimensionalModeNotice({ onSwitchTo3D: () => undefined });
    expect(document.getElementById("be-renderer-fallback-notice")).toBeNull();
  });

  it("is safe to call on every HUD render: later calls don't touch storage", () => {
    showTwoDimensionalModeNotice({ onSwitchTo3D: () => undefined });
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    for (let i = 0; i < 50; i += 1) showTwoDimensionalModeNotice({ onSwitchTo3D: () => undefined });
    expect(getItem).not.toHaveBeenCalled();
    expect(document.querySelectorAll("#be-renderer-fallback-notice")).toHaveLength(1);
    getItem.mockRestore();
  });

  it("does not stack on top of a fallback banner", () => {
    showRendererFallbackNotice("webgl2 unavailable");
    showTwoDimensionalModeNotice({ onSwitchTo3D: () => undefined });
    expect(noticeText()).toContain("3D map unavailable");
    expect(noticeText()).not.toContain("You're playing on the 2D map");
  });
});

describe("fallback banner", () => {
  beforeEach(() => {
    resetRendererFallbackNotice();
    document.body.innerHTML = "";
  });

  it("says a long browser error in plain words", () => {
    showRendererFallbackNotice(`THREE.WebGLRenderer: Error creating WebGL context. ${"Could not create a WebGL context, VENDOR = 0xffff, ".repeat(4)}`);
    expect(noticeText()).toContain("This device or browser can't draw it right now.");
    expect(noticeText()).not.toContain("VENDOR");
  });

  it("points at the settings field even when it has no retry button", () => {
    showRendererFallbackNotice("webgl2 unavailable");
    expect(noticeText()).toContain("Settings → Gameplay → Map Renderer");
    expect(document.getElementById("be-renderer-fallback-notice-retry")).toBeNull();
  });
});
