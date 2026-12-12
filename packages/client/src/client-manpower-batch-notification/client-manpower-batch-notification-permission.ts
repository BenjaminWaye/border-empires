import { LocalNotifications } from "@capacitor/local-notifications";
import { storageGet, storageSet } from "../client-state/client-storage.js";

/**
 * The phone's notification permission, cached for the app session so the
 * background path and every settings re-render read it without a native
 * round-trip. "prompt" means the OS can still ask; "denied" means only the
 * phone's own settings can turn it back on.
 */
export type NotificationPermission = "unknown" | "granted" | "denied" | "prompt";

export type NotificationPermissionPlugin = {
  check: () => Promise<NotificationPermission>;
  request: () => Promise<NotificationPermission>;
};

const fromPluginState = (display: string): NotificationPermission =>
  display === "granted" ? "granted" : display === "denied" ? "denied" : "prompt";

export const localNotificationPermissionPlugin: NotificationPermissionPlugin = {
  check: async () => fromPluginState((await LocalNotifications.checkPermissions()).display),
  request: async () => fromPluginState((await LocalNotifications.requestPermissions()).display)
};

let cached: NotificationPermission = "unknown";
let inFlight: Promise<NotificationPermission> | undefined;

export const cachedNotificationPermission = (): NotificationPermission => cached;

const settle = (run: () => Promise<NotificationPermission>): Promise<NotificationPermission> => {
  if (!inFlight) {
    inFlight = run()
      .catch((): NotificationPermission => "unknown")
      .then((next) => {
        cached = next;
        inFlight = undefined;
        return next;
      });
  }
  return inFlight;
};

/** Reads the OS permission (once per app session unless refreshed). */
export const checkNotificationPermission = (plugin: NotificationPermissionPlugin = localNotificationPermissionPlugin): Promise<NotificationPermission> =>
  cached === "unknown" ? settle(plugin.check) : Promise.resolve(cached);

/** Re-reads it, e.g. on resume: the player may have changed it in the phone's settings. */
export const refreshNotificationPermission = (plugin: NotificationPermissionPlugin = localNotificationPermissionPlugin): Promise<NotificationPermission> =>
  settle(plugin.check);

/** Shows the OS prompt where it still can; otherwise just reports the current answer. */
export const requestNotificationPermission = async (plugin: NotificationPermissionPlugin = localNotificationPermissionPlugin): Promise<NotificationPermission> => {
  // Let a check already running finish first, so the request is not answered by it.
  if (inFlight) await inFlight;
  return settle(plugin.request);
};

/** Notifications are on by default, so the app asks for the OS permission once, by itself; after that only the switch asks. */
export const MANPOWER_NOTIFICATION_AUTO_ASKED_KEY = "be.notifications.manpowerBatch.asked";
export const notificationAutoAskDone = (): boolean => storageGet(MANPOWER_NOTIFICATION_AUTO_ASKED_KEY) === "1";
export const markNotificationAutoAskDone = (): void => storageSet(MANPOWER_NOTIFICATION_AUTO_ASKED_KEY, "1");

/** Test hook: forget the cached answer. */
export const resetNotificationPermissionCache = (): void => {
  cached = "unknown";
  inFlight = undefined;
};
