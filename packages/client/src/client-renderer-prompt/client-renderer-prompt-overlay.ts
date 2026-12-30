// The renderer overlays owned by the HUD: the "3D is running slow" modal and
// the once-per-session "you're on the 2D map" notice. Split out of
// client-hud.ts (already over the repo's per-file line cap) — the HUD only
// hands over its state, DOM slot and re-render callback.
import { isAfcModuleLandingPlaying } from "../client-afc-module-delivery/client-afc-module-delivery-detect.js";
import { RENDERER_PROMPT_STORAGE_KEY } from "../client-constants.js";
import { openReportDialog } from "../client-bug-report/client-bug-report-hud.js";
import { hasSustainedLowFps } from "../client-fps-monitor/client-fps-monitor.js";
import { showTwoDimensionalModeNotice, stepTwoDimensionalNoticeAside } from "../client-renderer-fallback-notice/client-renderer-fallback-notice.js";
import { isTrue3DRendererActive, prefers2DRendererMode } from "../client-renderer-mode.js";
import { noticeModalOpen, noticePressRecent } from "../client-notice-gate/client-notice-gate.js";
import { isSeasonLobbyFullscreenActive } from "../client-season-lobby-fullscreen.js";
import { switchRenderer } from "../client-renderer-switch/client-renderer-switch.js";
import type { ClientState, storageSet } from "../client-state/client-state.js";
import {
  briefingInTheWay,
  RENDERER_PROMPT_FPS_THRESHOLD,
  RENDERER_PROMPT_LOW_FPS_MS,
  shouldShowRendererPrompt,
  shouldShowTwoDimensionalNotice
} from "./client-renderer-prompt.js";
import { liftRendererPromptOverlay } from "./client-renderer-prompt-layer.js";

export type RendererPromptOverlayDeps = {
  readonly state: ClientState;
  readonly overlayEl: HTMLDivElement;
  readonly wsUrl: string;
  readonly storageSet: typeof storageSet;
  readonly renderHud: () => void;
};

// Once the slow-3D prompt has appeared it stays up until the player answers
// it: a later warm-up hold (e.g. the Report Bug dialog opened from the
// prompt, or the page being backgrounded) must not yank it away mid-read.
let rendererPromptShown = false;

export const renderRendererPromptOverlay = (deps: RendererPromptOverlayDeps): void => {
  const { state, overlayEl, wsUrl } = deps;

  const twoDimensionalNoticeFits = shouldShowTwoDimensionalNotice({
    prefers2D: prefers2DRendererMode,
    connectionInitialized: state.connection === "initialized",
    authSessionReady: state.authSessionReady,
    profileSetupRequired: state.profileSetupRequired,
    changelogOpen: state.changelog.open,
    activityDashboardOpen: briefingInTheWay(state.activityDashboard),
    coveringSomething: isSeasonLobbyFullscreenActive(state) || document.querySelector(".ae-card") !== null || noticeModalOpen(document)
  });
  stepTwoDimensionalNoticeAside(!twoDimensionalNoticeFits);
  // A tap only delays its first showing: hidden on a press, its own buttons went from under the finger.
  if (twoDimensionalNoticeFits && !noticePressRecent(Date.now())) showTwoDimensionalModeNotice({ onSwitchTo3D: () => switchRenderer("3d") });

  const canShowRendererPrompt = shouldShowRendererPrompt({
    dismissed: state.rendererPrompt.dismissed,
    true3DActive: isTrue3DRendererActive(),
    sustainedLowFps:
      rendererPromptShown || (!isAfcModuleLandingPlaying(state.afcModuleLandings) && hasSustainedLowFps(RENDERER_PROMPT_FPS_THRESHOLD, RENDERER_PROMPT_LOW_FPS_MS, performance.now())),
    connectionInitialized: state.connection === "initialized",
    authSessionReady: state.authSessionReady,
    profileSetupRequired: state.profileSetupRequired,
    changelogOpen: state.changelog.open,
    activityDashboardOpen: briefingInTheWay(state.activityDashboard)
  });
  rendererPromptShown = canShowRendererPrompt;
  if (canShowRendererPrompt) liftRendererPromptOverlay(overlayEl);
  overlayEl.style.display = canShowRendererPrompt ? "grid" : "none";
  if (!canShowRendererPrompt) {
    if (overlayEl.innerHTML) overlayEl.innerHTML = "";
    return;
  }

  overlayEl.innerHTML = `
      <div class="guide-backdrop" id="renderer-prompt-backdrop"></div>
      <div class="guide-modal card" role="dialog" aria-modal="true" aria-labelledby="renderer-prompt-title">
        <div class="guide-modal-scroll">
          <h2 id="renderer-prompt-title" class="guide-title">3D is running slow on this device</h2>
          <p class="guide-body">Your device is rendering the 3D map at a low frame rate. Switch to the lighter 2D version for smoother performance? You can switch back any time in Settings → Gameplay → Map Renderer.</p>
          <div class="guide-actions">
            <button id="renderer-prompt-keep" class="panel-btn guide-secondary-btn" type="button">Keep 3D</button>
            <button id="renderer-prompt-switch" class="panel-btn guide-primary-btn" type="button">Switch to 2D</button>
          </div>
          <button id="renderer-prompt-report-bug" class="panel-btn guide-secondary-btn renderer-prompt-report-bug-btn" type="button">Report Bug</button>
        </div>
      </div>
    `;
  const dismissPrompt = (): void => {
    state.rendererPrompt.dismissed = true;
    deps.storageSet(RENDERER_PROMPT_STORAGE_KEY, "1");
    deps.renderHud();
  };
  const keepBtn = overlayEl.querySelector("#renderer-prompt-keep") as HTMLButtonElement | null;
  const switchBtn = overlayEl.querySelector("#renderer-prompt-switch") as HTMLButtonElement | null;
  const backdropEl = overlayEl.querySelector("#renderer-prompt-backdrop") as HTMLDivElement | null;
  if (keepBtn) keepBtn.onclick = dismissPrompt;
  if (backdropEl) backdropEl.onclick = dismissPrompt;
  if (switchBtn) {
    switchBtn.onclick = (): void => {
      deps.storageSet(RENDERER_PROMPT_STORAGE_KEY, "1");
      switchRenderer("2d");
    };
  }
  const reportBugBtn = overlayEl.querySelector("#renderer-prompt-report-bug") as HTMLButtonElement | null;
  if (reportBugBtn) {
    reportBugBtn.onclick = (): void => openReportDialog({ kind: "bug", state, wsUrl, renderHud: deps.renderHud });
  }
};
