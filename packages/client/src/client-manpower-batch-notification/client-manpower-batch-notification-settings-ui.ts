import { Capacitor } from "@capacitor/core";
import { manpowerBatchNotificationsEnabled, setManpowerBatchNotificationsEnabled } from "./client-manpower-batch-notification.js";
import {
  cachedNotificationPermission,
  checkNotificationPermission,
  requestNotificationPermission,
  type NotificationPermission
} from "./client-manpower-batch-notification-permission.js";

/**
 * The "Phone Notifications" block at the top of the notifications settings page,
 * shown in the native app only. The HUD rebuilds this markup on every render, so
 * everything the switch shows (permission, a request in progress, the refusal
 * hint) lives in module state and is drawn from it, never kept on the element.
 */

const DENIED_HINT = "Notifications are blocked for Border Empires. Allow them in your phone's settings, then try again.";

export type ManpowerNotificationSettingsDeps = {
  isNative: () => boolean;
  enabled: () => boolean;
  setEnabled: (enabled: boolean) => void;
  cachedPermission: () => NotificationPermission;
  checkPermission: () => Promise<NotificationPermission>;
  requestPermission: () => Promise<NotificationPermission>;
};

const defaultDeps: ManpowerNotificationSettingsDeps = {
  isNative: () => Capacitor.isNativePlatform(),
  enabled: manpowerBatchNotificationsEnabled,
  setEnabled: setManpowerBatchNotificationsEnabled,
  cachedPermission: cachedNotificationPermission,
  checkPermission: () => checkNotificationPermission(),
  requestPermission: () => requestNotificationPermission()
};

let requesting = false;
let hint = "";

/** Test hook. */
export const resetManpowerNotificationSettingsState = (): void => {
  requesting = false;
  hint = "";
};

/** On only when the player wants it and the OS allows it; until the permission is known, show the setting. */
const switchOn = (deps: ManpowerNotificationSettingsDeps): boolean => {
  if (requesting) return true;
  const permission = deps.cachedPermission();
  return deps.enabled() && (permission === "granted" || permission === "unknown");
};

export const manpowerNotificationSettingsHtml = (deps: ManpowerNotificationSettingsDeps = defaultDeps): string => {
  if (!deps.isNative()) return "";
  return `
    <div class="card auth-settings-card settings-email-notifications">
      <p class="settings-section-title">Phone Notifications</p>
      <div class="settings-email-notification-field">
        <label>
          <div class="row settings-email-notification-row">
            <input type="checkbox" class="sp-check" data-settings-manpower-batch-notification ${switchOn(deps) ? "checked" : ""} ${requesting ? "disabled" : ""} />
            <div>
              <p>Manpower Arrived</p>
              <p class="settings-email-notification-desc">A new batch of Manpower lands while the app is closed</p>
            </div>
          </div>
        </label>
        <p class="settings-email-notification-desc" data-settings-manpower-batch-notification-status role="status">${hint}</p>
      </div>
    </div>
  `;
};

/** Redraws the switch currently in `root` (the HUD may have replaced it since the click). */
const redraw = (root: ParentNode, deps: ManpowerNotificationSettingsDeps): void => {
  const input = root.querySelector<HTMLInputElement>("[data-settings-manpower-batch-notification]");
  if (input) {
    input.checked = switchOn(deps);
    input.disabled = requesting;
  }
  const status = root.querySelector<HTMLElement>("[data-settings-manpower-batch-notification-status]");
  if (status) status.textContent = hint;
};

export const bindManpowerNotificationSettingsControls = (root: ParentNode, deps: ManpowerNotificationSettingsDeps = defaultDeps): void => {
  const input = root.querySelector<HTMLInputElement>("[data-settings-manpower-batch-notification]");
  if (!input) return;
  // The first render cannot know the permission yet; read it once per app session (cached after).
  if (deps.cachedPermission() === "unknown") {
    void deps.checkPermission().then(() => {
      if (!requesting) redraw(root, deps);
    });
  }
  input.onchange = async () => {
    hint = "";
    if (!input.checked) {
      deps.setEnabled(false);
      redraw(root, deps);
      return;
    }
    requesting = true;
    redraw(root, deps);
    const permission = await deps.requestPermission().catch((): NotificationPermission => "unknown");
    requesting = false;
    const granted = permission === "granted";
    deps.setEnabled(granted);
    if (!granted) hint = DENIED_HINT;
    redraw(root, deps);
  };
};
