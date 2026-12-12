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
import {
  checkNotificationPermission,
  markNotificationAutoAskDone,
  notificationAutoAskDone,
  refreshNotificationPermission,
  requestNotificationPermission,
  type NotificationPermission
} from "./client-manpower-batch-notification-permission.js";

/**
 * Native app only: while the app is in the background, a phone notification
 * lands with each manpower refill batch. Planned when the app goes to the
 * background, cleared when it comes back, so a player looking at the game is
 * never notified about a batch they can see arrive. On by default: the app asks
 * for the OS permission once, by itself, the first time the player is in a game.
 */

/** Device setting (this phone, not the account). Absent means on. */
export const MANPOWER_BATCH_NOTIFICATIONS_STORAGE_KEY = "be.notifications.manpowerBatch";

export const manpowerBatchNotificationsEnabled = (): boolean => storageGet(MANPOWER_BATCH_NOTIFICATIONS_STORAGE_KEY) !== "off";
export const setManpowerBatchNotificationsEnabled = (enabled: boolean): void =>
  storageSet(MANPOWER_BATCH_NOTIFICATIONS_STORAGE_KEY, enabled ? "on" : "off");

/** How often the one-time permission ask checks whether the player has reached a game yet. */
export const AUTO_ASK_POLL_MS = 5_000;

export type ManpowerNotificationState = Pick<
  ClientState,
  | "me"
  | "manpower"
  | "manpowerCap"
  | "manpowerRegenPerMinute"
  | "nextManpowerBatchAmount"
  | "nextManpowerBatchAmountAt"
  | "manpowerSyncedAt"
  | "developmentQueue"
>;

export type ManpowerNotificationDeps = {
  isNative: () => boolean;
  enabled: () => boolean;
  permission: () => Promise<NotificationPermission>;
  refreshPermission: () => Promise<NotificationPermission>;
  requestPermission: () => Promise<NotificationPermission>;
  autoAskDone: () => boolean;
  markAutoAskDone: () => void;
  /** Adds or replaces (same id) these notifications. */
  schedule: (planned: readonly PlannedManpowerNotification[]) => Promise<void>;
  cancel: (ids: readonly number[]) => Promise<void>;
  removeDelivered: (ids: readonly number[]) => Promise<void>;
  onAppStateChange: (listener: (isActive: boolean) => void) => void;
  every: (run: () => void, ms: number) => () => void;
  now: () => number;
  warn: (message: string, error: unknown) => void;
};

const defaultDeps: ManpowerNotificationDeps = {
  isNative: () => Capacitor.isNativePlatform(),
  enabled: manpowerBatchNotificationsEnabled,
  permission: () => checkNotificationPermission(),
  refreshPermission: () => refreshNotificationPermission(),
  requestPermission: () => requestNotificationPermission(),
  autoAskDone: notificationAutoAskDone,
  markAutoAskDone: markNotificationAutoAskDone,
  schedule: async (planned) => {
    await LocalNotifications.schedule({
      notifications: planned.map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        // Inexact on purpose: exact would send the player to Android's "Alarms & reminders" screen.
        // Android may then deliver late (up to about an hour on Android 12+, more for far-off ones on older versions).
        schedule: { at: new Date(item.atMs), allowWhileIdle: true },
        isExactNotification: false
      }))
    });
  },
  cancel: async (ids) => {
    await LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) });
  },
  removeDelivered: async (ids) => {
    await LocalNotifications.removeDeliveredNotificationsById({ ids: [...ids] });
  },
  onAppStateChange: (listener) => {
    void App.addListener("appStateChange", ({ isActive }) => listener(isActive));
  },
  every: (run, ms) => {
    const timer = setInterval(run, ms);
    return () => clearInterval(timer);
  },
  now: () => Date.now(),
  warn: (message, error) => console.warn(message, error)
};

export const planFromState = (state: ManpowerNotificationState, nowMs: number): PlannedManpowerNotification[] => {
  const syncedAtMs = state.manpowerSyncedAt;
  return planManpowerBatchNotifications(
    {
      playerId: state.me,
      manpower: state.manpower,
      manpowerCap: state.manpowerCap,
      manpowerRegenPerMinute: state.manpowerRegenPerMinute,
      syncedAtMs,
      nextBatchAmount:
        syncedAtMs === undefined ? undefined : freshNextBatchAmount(state.me, state.nextManpowerBatchAmount, state.nextManpowerBatchAmountAt, syncedAtMs),
      queuedOrdersSpendBatches: state.developmentQueue.length > 0
    },
    nowMs
  );
};

/**
 * Going to the background: schedule first, with as few native calls before it as possible, since the
 * WebView can be suspended soon after. Same ids replace the last plan; ids the plan no longer uses are
 * cancelled after. Coming back: cancel every pending one and clear delivered ones from the tray.
 */
export const syncManpowerBatchNotifications = async (
  state: ManpowerNotificationState,
  isActive: boolean,
  deps: ManpowerNotificationDeps = defaultDeps
): Promise<void> => {
  if (isActive) {
    await deps.cancel(MANPOWER_BATCH_NOTIFICATION_IDS);
    await deps.removeDelivered(MANPOWER_BATCH_NOTIFICATION_IDS);
    void deps.refreshPermission().catch(() => undefined);
    return;
  }
  const planned = deps.enabled() && (await deps.permission()) === "granted" ? planFromState(state, deps.now()) : [];
  if (planned.length > 0) await deps.schedule(planned);
  const used = new Set(planned.map((item) => item.id));
  await deps.cancel(MANPOWER_BATCH_NOTIFICATION_IDS.filter((id) => !used.has(id)));
};

/** Asks for the OS permission once, by itself, as soon as the player is in a game; true once there is nothing left to do. */
export const maybeAutoAskPermission = async (state: Pick<ClientState, "me">, deps: ManpowerNotificationDeps = defaultDeps): Promise<boolean> => {
  if (deps.autoAskDone() || !deps.enabled()) return true;
  if (!state.me) return false;
  deps.markAutoAskDone();
  if ((await deps.permission()) === "prompt") await deps.requestPermission();
  return true;
};

export const installManpowerBatchNotifications = (state: ManpowerNotificationState, deps: ManpowerNotificationDeps = defaultDeps): void => {
  if (!deps.isNative()) return;
  // Calls run one after another, so a quick background/foreground flip cannot leave a stale plan behind.
  let queue: Promise<void> = Promise.resolve();
  const enqueue = (isActive: boolean): void => {
    queue = queue.then(() => syncManpowerBatchNotifications(state, isActive, deps)).catch((error: unknown) => {
      deps.warn("[manpower-notifications] could not update phone notifications", error);
    });
  };
  deps.onAppStateChange(enqueue);
  // The app starts in the foreground: clear anything left from when it was last in the background.
  enqueue(true);
  let asking = false;
  const stop = deps.every(() => {
    if (asking) return;
    asking = true;
    void maybeAutoAskPermission(state, deps)
      .catch((error: unknown) => {
        deps.warn("[manpower-notifications] permission prompt failed", error);
        return true;
      })
      .then((done) => {
        asking = false;
        if (done) stop();
      });
  }, AUTO_ASK_POLL_MS);
};
