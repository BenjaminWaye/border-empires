// The "Show Hints" settings-panel row, mirroring
// client-audio-settings-ui.ts's structure. Toggles the same global
// discovery-tip mute the toast's "don't show tooltips" checkbox sets
// (client-discovery-tips-storage.ts), now server-persisted (see
// client-hint-server-sync.ts) so the choice survives a browser data clear
// or a different device instead of only living in localStorage.
import { settingsToggleRowHtml } from "../client-hud/client-settings-controls.js";
import { clearDiscoveryTipsMute, isDiscoveryTipsMuted, muteDiscoveryTips } from "./client-discovery-tips-storage.js";
import { readGuideProgress, restartGuide } from "../client-tutorial-guide/tutorial-guide-storage.js";
import { reopenTutorialGuideCard, startTutorialGuidePath } from "../client-tutorial-guide/tutorial-guide.js";
import { GUIDE_PATH_TITLE, otherGuidePathOffer, type GuidePath } from "../client-tutorial-guide/tutorial-guide-paths.js";

// Only accounts enrolled in the tutorial guide (every player, once per season)
// get a Restart button; an account with no stored guide status has none.
// Once one of the guide's endings is finished, the other one (First battle or Grow your town) can be started
// here too (tutorial-guide-paths.ts), as on the Guide complete card.
const otherPathButtonHtml = (authEmail?: string | null): string => {
  const offer = otherGuidePathOffer(new Set(readGuideProgress(authEmail).steps));
  return offer ? ` <button type="button" class="panel-btn" data-settings-guide-path="${offer}">Guide: ${GUIDE_PATH_TITLE[offer]}</button>` : "";
};

const restartGuideRowHtml = (authEmail?: string | null): string =>
  readGuideProgress(authEmail).status
    ? `<div class="settings-guide-restart-row"><button type="button" class="panel-btn" data-settings-restart-guide>Restart guide</button>${otherPathButtonHtml(authEmail)}</div>`
    : "";

const isGuidePath = (value: string | null): value is GuidePath => value === "battle" || value === "grow";

export const hintsSettingsFieldHtml = (authEmail?: string | null): string => `
        <div class="settings-hints-field">
          ${settingsToggleRowHtml({
            attrs: "data-settings-hints-enabled",
            checked: !isDiscoveryTipsMuted(authEmail),
            title: "Show Hints",
            hint: "Tips that explain new things the first time you meet them."
          })}
          ${restartGuideRowHtml(authEmail)}
        </div>`;

/** Binds the checkbox rendered by hintsSettingsFieldHtml() within `root`. */
export const bindHintsSettingsControls = (root: ParentNode, authEmail?: string | null): void => {
  (root.querySelectorAll("[data-settings-hints-enabled]") as NodeListOf<HTMLInputElement>).forEach((input) => {
    input.onchange = () => {
      if (input.checked) clearDiscoveryTipsMute(authEmail);
      else muteDiscoveryTips(authEmail);
    };
  });
  (root.querySelectorAll("[data-settings-restart-guide]") as NodeListOf<HTMLButtonElement>).forEach((button) => {
    button.onclick = () => {
      restartGuide(authEmail);
      reopenTutorialGuideCard();
      button.textContent = "Guide restarted";
      button.disabled = true;
    };
  });
  (root.querySelectorAll("[data-settings-guide-path]") as NodeListOf<HTMLButtonElement>).forEach((button) => {
    button.onclick = () => {
      const path = button.getAttribute("data-settings-guide-path");
      if (!isGuidePath(path)) return;
      startTutorialGuidePath(path, authEmail);
      button.textContent = "Guide started";
      button.disabled = true;
    };
  });
};
