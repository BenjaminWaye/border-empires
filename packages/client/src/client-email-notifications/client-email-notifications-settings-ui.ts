// The email section of the "Notifications" settings sub-page: one checkbox per gameplay
// email category the gateway can send (email-alerts.ts), mirroring
// client-audio-settings-ui.ts's field-builder + binder split. Every category
// defaults to on, matching the server's opt-out model.
import {
  getEmailNotificationPrefs,
  setEmailNotificationPref,
  type EmailNotificationCategory
} from "./client-email-notification-prefs-storage.js";
import {
  bindManpowerNotificationSettingsControls,
  manpowerNotificationSettingsHtml
} from "../client-manpower-batch-notification/client-manpower-batch-notification-settings-ui.js";

const CATEGORY_LABELS: Array<{ id: EmailNotificationCategory; title: string; desc: string }> = [
  { id: "allianceRequest", title: "Fealty Offers", desc: "Someone swears or demands fealty" },
  { id: "allianceBreak", title: "Oath Breaks", desc: "A liege or sworn House starts breaking its oath with you" },
  { id: "truceOffer", title: "Truce Offers", desc: "Someone offers your empire a truce" },
  { id: "truceEnding", title: "Truce Ending", desc: "One of your truces has about an hour left" },
  { id: "attackAlert", title: "Attacks", desc: "Your empire is attacked" },
  { id: "aetherPurgeAlert", title: "Aether Purges", desc: "Your empire is hit with an Aether Purge" },
  { id: "aetherHijackAlert", title: "Tower Hijacks", desc: "Someone starts taking over one of your Aether Towers" },
  { id: "seasonStart", title: "New Sector Contest", desc: "A new Sector Contest begins" },
  { id: "manpowerFull", title: "Manpower Full", desc: "Your manpower reaches its cap while you're away" },
  { id: "empireFell", title: "Empire Fell", desc: "Your empire loses its last territory and gets a new start" }
];

export const emailNotificationsSettingsPageHtml = (): string => {
  const prefs = getEmailNotificationPrefs();
  return `${manpowerNotificationSettingsHtml()}
    <div class="card auth-settings-card settings-email-notifications">
      <p class="settings-section-title">Email Notifications</p>
      <p>Choose which gameplay emails Border Empires can send to your account's email address.</p>
      ${CATEGORY_LABELS.map(
        (category) => `
      <div class="settings-email-notification-field">
        <label>
          <div class="row settings-email-notification-row">
            <input type="checkbox" class="sp-check" data-settings-email-notification="${category.id}" ${prefs[category.id] ? "checked" : ""} />
            <div>
              <p>${category.title}</p>
              <p class="settings-email-notification-desc">${category.desc}</p>
            </div>
          </div>
        </label>
      </div>`
      ).join("")}
    </div>
  `;
};

/** Binds the checkboxes rendered by emailNotificationsSettingsPageHtml() within `root`. */
export const bindEmailNotificationsSettingsControls = (root: ParentNode): void => {
  bindManpowerNotificationSettingsControls(root);
  (root.querySelectorAll("[data-settings-email-notification]") as NodeListOf<HTMLInputElement>).forEach((input) => {
    input.onchange = () => {
      const category = input.dataset.settingsEmailNotification as EmailNotificationCategory | undefined;
      if (!category) return;
      setEmailNotificationPref(category, input.checked);
    };
  });
};
