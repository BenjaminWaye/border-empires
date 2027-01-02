// When the 3D renderer fails to start (or its WebGL context is lost
// mid-session) the app silently falls back to the 2D renderer. Silently is
// the problem: on a phone there is no console to read, so the only signal a
// player gets is "the map looks different on my iPhone than on my laptop",
// and the only signal we get is nothing at all.
//
// This is a small dismissible banner carrying the actual reason string, so a
// player on a device we can't reproduce on can read it out (or screenshot
// it), and so the reason is on screen next to the "Download Diagnostics"
// button that ships the full probe.
//
// Self-contained inline styles, matching client-global-error-guard.ts: this
// has to render even when the failure happened early enough that the HUD
// stylesheet path is not the thing to depend on. The colours are HUD v2's
// ink/brass tokens (client-hud-v2.css) copied as literals for the same reason.
//
// The same banner also announces a *chosen* 2D session (`?renderer=2d`, from
// the "Switch to 2D" prompt or a shared link), where nothing failed and so no
// fallback banner ever fired — see showTwoDimensionalModeNotice.

const NOTICE_ID = "be-renderer-fallback-notice";

let shown = false;

type NoticeContent = {
  readonly title: string;
  /** Already HTML-escaped. */
  readonly detail: string;
  readonly footnote?: string;
  readonly actionLabel?: string;
};

const SETTINGS_POINTER = "You can switch renderers any time in Settings → Gameplay → Map Renderer.";

const buildMarkup = (content: NoticeContent): string => `
  <div style="display:flex;align-items:flex-start;gap:10px;">
    <div style="flex:1;min-width:0;">
      <div style="font-size:13px;font-weight:600;margin-bottom:3px;">${content.title}</div>
      <div style="font-size:11px;color:#bda880;line-height:1.45;word-break:break-word;">${content.detail}</div>
      ${
        content.footnote
          ? `<div style="font-size:11px;color:#a8997c;line-height:1.45;margin-top:4px;">${content.footnote}</div>`
          : ""
      }
      ${
        content.actionLabel
          ? `<button id="${NOTICE_ID}-retry" type="button"
               style="margin-top:6px;padding:3px 10px;border-radius:4px;border:1px solid #8a6f35;background:#1d1913;color:#d9b25c;font-size:11px;line-height:1.4;cursor:pointer;">${content.actionLabel}</button>`
          : ""
      }
    </div>
    <button id="${NOTICE_ID}-close" type="button" aria-label="Dismiss"
      style="flex:none;padding:2px 8px;border-radius:4px;border:1px solid #5a4828;background:transparent;color:#bda880;font-size:14px;line-height:1.4;cursor:pointer;">×</button>
  </div>
`;

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => {
    if (char === "&") return "&amp;";
    if (char === "<") return "&lt;";
    if (char === ">") return "&gt;";
    if (char === '"') return "&quot;";
    return "&#39;";
  });

export type RendererFallbackNoticeOptions = {
  /**
   * Called when the player clicks "Try 3D again". Present only for the
   * crash-loop-brake reason (see client-three-renderer-host.ts) — the other
   * failure reasons (a WebGL init throw, a mid-session context loss) are
   * per-attempt and retrying them without a page reload wouldn't help, so
   * omitting this hides the button rather than showing a retry that can't
   * work.
   */
  readonly onRetry?: () => void;
};

/**
 * How long the chosen-2D notice stays up on its own. It sat on the guide's first card ("Drag the map to look
 * around") on phones until closed (UI review 2026-11-30); a failure banner stays, since it carries the reason.
 */
export const TWO_D_NOTICE_AUTO_DISMISS_MS = 12_000;

/**
 * Counts `ms` of visible, untouched time, then removes `notice`. A pointer on it or focus inside it pauses the count
 * (it restarts in full on leave), and so does a hidden page, so it never expires unseen or under a finger.
 */
const armAutoDismiss = (notice: HTMLElement, ms: number): { hold: () => void; release: () => void } => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let held = false;
  const stop = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const start = (): void => {
    stop();
    if (held || !notice.isConnected || document.visibilityState === "hidden") return;
    timer = setTimeout(() => {
      notice.remove();
      document.removeEventListener("visibilitychange", onVisibility);
    }, ms);
  };
  const onVisibility = (): void => (document.visibilityState === "hidden" ? stop() : start());
  const hold = (): void => {
    held = true;
    stop();
  };
  const release = (): void => {
    held = false;
    start();
  };
  notice.addEventListener("pointerenter", hold);
  notice.addEventListener("pointerleave", release);
  notice.addEventListener("focusin", hold);
  notice.addEventListener("focusout", release);
  document.addEventListener("visibilitychange", onVisibility);
  document.getElementById(`${NOTICE_ID}-close`)?.addEventListener("click", () => {
    stop();
    document.removeEventListener("visibilitychange", onVisibility);
  });
  start();
  return { hold, release };
};

/** The timed notice on screen, for stepTwoDimensionalNoticeAside. */
let timedNotice: { element: HTMLElement; aside: boolean; hold: () => void; release: () => void } | undefined;

/** The browser's own error runs to a paragraph and says nothing to a player; diagnostics keep it (six-player playtest 2026-12-31). */
const NO_WEBGL = "This device or browser can't draw it right now.";
const LONGEST_REASON = 80;

/** Mounts the banner. Returns false (and does nothing) if one was already shown or there is no DOM. */
const showNotice = (content: NoticeContent, onAction?: () => void, autoDismissMs?: number): boolean => {
  if (shown) return false;
  if (typeof document === "undefined" || !document.body) return false;
  shown = true;

  const notice = document.createElement("div");
  notice.id = NOTICE_ID;
  notice.setAttribute("role", "status");
  notice.style.cssText =
    "position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top, 0px) + 10px);z-index:2147483646;" +
    "max-width:min(460px, calc(100vw - 24px));padding:10px 12px;border-radius:4px;background:#0f0d0a;border:1px solid #8a6f35;" +
    "box-shadow:0 8px 28px rgba(0,0,0,0.45);font-family:Spectral,Georgia,serif;color:#ece2cc;";
  notice.innerHTML = buildMarkup(content);
  document.body.appendChild(notice);

  document.getElementById(`${NOTICE_ID}-close`)?.addEventListener("click", () => notice.remove());
  document.getElementById(`${NOTICE_ID}-retry`)?.addEventListener("click", () => onAction?.());
  if (autoDismissMs !== undefined) timedNotice = { element: notice, aside: false, ...armAutoDismiss(notice, autoDismissMs) };
  return true;
};

/**
 * Shows the fallback banner once per session. Safe to call from any failure
 * path (init throw, context loss) — repeat calls after the first are ignored,
 * so a context loss that follows a failed init doesn't stack banners.
 */
export const showRendererFallbackNotice = (reason: string, options?: RendererFallbackNoticeOptions): void => {
  showNotice(
    {
      title: "3D map unavailable — showing the 2D map",
      detail: escapeHtml(reason.length > LONGEST_REASON ? NO_WEBGL : reason),
      footnote: SETTINGS_POINTER,
      ...(options?.onRetry ? { actionLabel: "Try 3D again" } : {})
    },
    options?.onRetry
  );
};

const TWO_D_NOTICE_SEEN_KEY = "be-renderer-2d-notice-seen";

// The HUD re-renders constantly and calls showTwoDimensionalModeNotice each
// time, so once the notice has been shown (or skipped as already seen) this
// short-circuits before touching storage again.
let twoDimensionalNoticeHandled = false;

const twoDimensionalNoticeSeen = (): boolean => {
  try {
    return window.localStorage.getItem(TWO_D_NOTICE_SEEN_KEY) === "1";
  } catch {
    return false;
  }
};

const markTwoDimensionalNoticeSeen = (): void => {
  try {
    window.localStorage.setItem(TWO_D_NOTICE_SEEN_KEY, "1");
  } catch {
    // Storage blocked — the in-memory `shown` latch still limits it to once per load.
  }
};

/**
 * Announces that the player is on the 2D map by choice (`?renderer=2d`) and
 * how to get back to 3D. Once per device: said again on every visit it lay over
 * the away report (fast playtest run 14, pt-oldphone). The Settings field stays
 * the way back.
 */
export const showTwoDimensionalModeNotice = (options: { readonly onSwitchTo3D: () => void }): void => {
  if (twoDimensionalNoticeHandled || typeof window === "undefined") return;
  if (twoDimensionalNoticeSeen()) {
    twoDimensionalNoticeHandled = true;
    return;
  }
  const mounted = showNotice(
    {
      title: "You're playing on the 2D map",
      detail: "The 3D map is the default on most devices.",
      footnote: SETTINGS_POINTER,
      actionLabel: "Switch to 3D map"
    },
    options.onSwitchTo3D,
    TWO_D_NOTICE_AUTO_DISMISS_MS
  );
  if (!mounted) return;
  twoDimensionalNoticeHandled = true;
  markTwoDimensionalNoticeSeen();
};

/**
 * Hides the chosen-2D notice while something else is open, and brings it back with its full time after. It mounts the
 * moment the map is ready, and the Chronicle opened under it a moment later (seen on a phone, 2026-12-31).
 */
export const stepTwoDimensionalNoticeAside = (aside: boolean): void => {
  if (!timedNotice || timedNotice.aside === aside) return;
  timedNotice.aside = aside;
  timedNotice.element.style.display = aside ? "none" : "";
  if (aside) timedNotice.hold();
  else timedNotice.release();
};

/** Test-only: clears the once-per-session latch. */
export const resetRendererFallbackNotice = (): void => {
  shown = false;
  timedNotice = undefined;
  twoDimensionalNoticeHandled = false;
};
