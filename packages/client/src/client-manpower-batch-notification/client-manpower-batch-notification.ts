import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { ClientState } from "../client-state/client-state.js";
import { storageGet, storageSet } from "../client-state/client-storage.js";
import { freshNextBatchAmount } from "../client-manpower-gauge/client-manpower-refill.js";
import {
  MANPOWER_BATCH_NOTIFICATION_IDS,
  planManpowerBatchNotifications,
  type PlannedManpowerNotification
} from "./client-manpower-batch-notification-plan.js";

/**
 * Native app only: while the app is in the background, a phone notification
 * lands with each manpower refill batch. Planned when the app goes to the
 * background, cleared when it comes back, so a player looking at the game is
 * never notified about a batch they can see arrive.
 */

/** Device setting (this phone, not the account). Absent means on: nothing is shown until the OS permission is granted too. */
export const MANPOWER_BATCH_NOTIFICATIONS_STORAGE_KEY = "be.notifications.manpowerBatch";

export const manpowerBatchNotificationsEnabled = (): boolean => storageGet(MANPOWER_BATCH_NOTIFICATIONS_STORAGE_KEY) !== "off";
export const setManpowerBatchNotificationsEnabled = (enabled: boolean): void =>
  storageSet(MANPOWER_BATCH_NOTIFICATIONS_STORAGE_KEY, enabled ? "on" : "off");

export type ManpowerNotificationState = Pick<
  ClientState,
  "me" | "manpower" | "manpowerCap" | "manpowerRegenPerMinute" | "nextManpowerBatchAmount" | "nextManpowerBatchAmountAt"
>;

export type ManpowerNotificationDeps = {
  isNative: () => boolean;
  enabled: () => boolean;
  permissionGranted: () => Promise<boolean>;
  schedule: (planned: readonly PlannedManpowerNotification[]) => Promise<void>;
  /** Cancels pending ones and removes delivered ones from the tray. */
  clear: (ids: readonly number[]) => Promise<void>;
  onAppStateChange: (listener: (isActive: boolean) => void) => void;
  now: () => number;
};

const defaultDeps: ManpowerNotificationDeps = {
  isNative: () => Capacitor.isNativePlatform(),
  enabled: manpowerBatchNotificationsEnabled,
  permissionGranted: async () => (await LocalNotifications.checkPermissions()).display === "granted",
  schedule: async (planned) => {
    await LocalNotifications.schedule({
      notifications: planned.map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        // allowWhileIdle so Doze does not hold it for hours; never exact, which would send the player to
        // Android's "Alarms & reminders" settings screen. A batch announced a few minutes late is fine.
        schedule: { at: new Date(item.atMs), allowWhileIdle: true },
        isExactNotification: false
      }))
    });
  },
  clear: async (ids) => {
    const notifications = ids.map((id) => ({ id }));
    await LocalNotifications.cancel({ notifications });
    await LocalNotifications.removeDeliveredNotificationsById({ ids: [...ids] });
  },
  onAppStateChange: (listener) => {
    void App.addListener("appStateChange", ({ isActive }) => listener(isActive));
  },
  now: () => Date.now()
};

/** Replaces this feature's notifications with a fresh plan when the app goes to the background; clears them when it returns. */
export const syncManpowerBatchNotifications = async (
  state: ManpowerNotificationState,
  isActive: boolean,
  deps: ManpowerNotificationDeps = defaultDeps
): Promise<void> => {
  await deps.clear(MANPOWER_BATCH_NOTIFICATION_IDS);
  if (isActive || !deps.enabled() || !(await deps.permissionGranted())) return;
  const nowMs = deps.now();
  const planned = planManpowerBatchNotifications(
    {
      playerId: state.me,
      manpower: state.manpower,
      manpowerCap: state.manpowerCap,
      manpowerRegenPerMinute: state.manpowerRegenPerMinute,
      nextBatchAmount: freshNextBatchAmount(state.me, state.nextManpowerBatchAmount, state.nextManpowerBatchAmountAt, nowMs)
    },
    nowMs
  );
  if (planned.length > 0) await deps.schedule(planned);
};

export const installManpowerBatchNotifications = (state: ManpowerNotificationState, deps: ManpowerNotificationDeps = defaultDeps): void => {
  if (!deps.isNative()) return;
  // Calls run one after another, so a quick background/foreground flip cannot leave a stale plan behind.
  let queue: Promise<void> = Promise.resolve();
  const enqueue = (isActive: boolean): void => {
    queue = queue.then(() => syncManpowerBatchNotifications(state, isActive, deps)).catch(() => {
      /* A failed schedule only costs the notification; the game keeps running. */
    });
  };
  deps.onAppStateChange(enqueue);
  // Clear anything left from the last session (the app was closed while in the background).
  enqueue(true);
};
