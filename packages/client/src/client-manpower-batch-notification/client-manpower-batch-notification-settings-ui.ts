import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { manpowerBatchNotificationsEnabled, setManpowerBatchNotificationsEnabled } from "./client-manpower-batch-notification.js";

/**
 * The "Phone Notifications" block at the top of the notifications settings page,
 * shown in the native app only. Turning the switch on asks for the OS
 * permission; if the player refuses, the switch goes back off and says where to
 * allow it.
 */

const DENIED_HINT = "Notifications are blocked for Border Empires. Allow them in your phone's settings, then try again.";

export type ManpowerNotificationSettingsDeps = {
  isNative: () => boolean;
  enabled: () => boolean;
  setEnabled: (enabled: boolean) => void;
  permissionGranted: () => Promise<boolean>;
  /** Asks the OS where it still can; resolves true once notifications are allowed. */
  requestPermission: () => Promise<boolean>;
};

const defaultDeps: ManpowerNotificationSettingsDeps = {
  isNative: () => Capacitor.isNativePlatform(),
  enabled: manpowerBatchNotificationsEnabled,
  setEnabled: setManpowerBatchNotificationsEnabled,
  permissionGranted: async () => (await LocalNotifications.checkPermissions()).display === "granted",
  requestPermission: async () => (await LocalNotifications.requestPermissions()).display === "granted"
};

export const manpowerNotificationSettingsHtml = (deps: ManpowerNotificationSettingsDeps = defaultDeps): string => {
  if (!deps.isNative()) return "";
  return `
    <div class="card auth-settings-card settings-email-notifications">
      <p class="settings-section-title">Phone Notifications</p>
      <div class="settings-email-notification-field">
        <label>
          <div class="row settings-email-notification-row">
            <input type="checkbox" class="sp-check" data-settings-manpower-batch-notification ${deps.enabled() ? "checked" : ""} />
            <div>
              <p>Manpower Arrived</p>
              <p class="settings-email-notification-desc">A new batch of Manpower lands while the app is closed</p>
            </div>
          </div>
        </label>
        <p class="settings-email-notification-desc" data-settings-manpower-batch-notification-status role="status"></p>
      </div>
    </div>
  `;
};

export const bindManpowerNotificationSettingsControls = (root: ParentNode, deps: ManpowerNotificationSettingsDeps = defaultDeps): void => {
  const input = root.querySelector<HTMLInputElement>("[data-settings-manpower-batch-notification]");
  if (!input) return;
  const status = root.querySelector<HTMLElement>("[data-settings-manpower-batch-notification-status]");
  // On by default, but nothing is sent until the OS allows it: show it off until then.
  if (input.checked) {
    void deps.permissionGranted().catch(() => false).then((granted) => {
      if (!granted) input.checked = false;
    });
  }
  input.onchange = async () => {
    if (status) status.textContent = "";
    if (!input.checked) {
      deps.setEnabled(false);
      return;
    }
    input.disabled = true;
    const granted = await deps.requestPermission().catch(() => false);
    input.disabled = false;
    input.checked = granted;
    deps.setEnabled(granted);
    if (!granted && status) status.textContent = DENIED_HINT;
  };
};
