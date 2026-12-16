import { Capacitor } from "@capacitor/core";
import { AppUpdate, AppUpdateAvailability, AppUpdateResultCode, type AppUpdateInfo, type AppUpdateResult } from "@capawesome/capacitor-app-update";

/** Apple ID of Border Empires (apps/mobile/store/apple-app.json); the App Store needs it to open the listing. */
export const APPLE_APP_STORE_ID = "6825524099";

type UpdatePlatform = "android" | "ios";

export type NativeUpdateDeps = {
  platform: () => string;
  isNative: () => boolean;
  /** iOS reads `country` as the App Store storefront to look the app up in. */
  getInfo: (country?: string) => Promise<AppUpdateInfo>;
  /** Android only: Google Play's own full-screen update flow. Reports failures as result codes, not rejections. */
  performImmediateUpdate: () => Promise<AppUpdateResult>;
  /** Device locale, e.g. "en-GB". */
  locale: () => string;
  openStore: (platform: UpdatePlatform) => Promise<void>;
};

const defaultDeps: NativeUpdateDeps = {
  platform: () => Capacitor.getPlatform(),
  isNative: () => Capacitor.isNativePlatform(),
  getInfo: (country) => AppUpdate.getAppUpdateInfo(country ? { country } : undefined),
  performImmediateUpdate: () => AppUpdate.performImmediateUpdate(),
  locale: () => navigator.language,
  openStore: (platform) => AppUpdate.openAppStore(platform === "ios" ? { appId: APPLE_APP_STORE_ID } : {})
};

/** Region of a locale like "en-GB" (lower-cased for the App Store lookup), if it names one. */
export const storefrontCountry = (locale: string): string | undefined => {
  const region = locale.split(/[-_]/).slice(1).find((part) => /^[A-Za-z]{2}$/.test(part));
  return region?.toLowerCase();
};

export const nativeUpdateIsAvailable = (info: AppUpdateInfo): boolean =>
  info.updateAvailability === AppUpdateAvailability.UPDATE_AVAILABLE;

const storeName = (platform: UpdatePlatform): string => (platform === "ios" ? "the App Store" : "Google Play");

/** Starts the store's update: Play's in-app flow where allowed, otherwise the store listing. */
export const startNativeUpdate = async (platform: UpdatePlatform, info: AppUpdateInfo, deps: NativeUpdateDeps = defaultDeps): Promise<void> => {
  if (platform === "android" && info.immediateUpdateAllowed) {
    try {
      const { code } = await deps.performImmediateUpdate();
      // A player who cancels Play's own screen has answered; any failure falls back to the listing.
      if (code === AppUpdateResultCode.OK || code === AppUpdateResultCode.CANCELED) return;
    } catch { /* Fall back to the Play listing. */ }
  }
  await deps.openStore(platform);
};

export const showNativeUpdatePrompt = (platform: UpdatePlatform, info: AppUpdateInfo, deps: NativeUpdateDeps = defaultDeps): HTMLElement => {
  document.querySelector(".native-update-prompt")?.remove();
  const prompt = document.createElement("div");
  prompt.className = "native-update-prompt";
  prompt.setAttribute("role", "alertdialog");
  prompt.setAttribute("aria-modal", "true");
  prompt.setAttribute("aria-labelledby", "native-update-title");
  prompt.setAttribute("aria-describedby", "native-update-body");
  const card = document.createElement("div");
  card.className = "native-update-card";
  const title = document.createElement("h2");
  title.id = "native-update-title";
  title.textContent = "Update available";
  const body = document.createElement("p");
  body.id = "native-update-body";
  const version = info.availableVersionName ? ` (version ${info.availableVersionName})` : "";
  body.textContent = `A newer version of Border Empires${version} is on ${storeName(platform)}. Update for the latest fixes and features.`;
  const actions = document.createElement("div");
  actions.className = "native-update-actions";
  const later = document.createElement("button");
  later.type = "button";
  later.className = "native-update-later";
  later.textContent = "Later";
  later.onclick = () => prompt.remove();
  const update = document.createElement("button");
  update.type = "button";
  update.className = "native-update-now";
  update.textContent = "Update";
  update.onclick = async () => {
    update.disabled = true;
    try {
      await startNativeUpdate(platform, info, deps);
      prompt.remove();
    } catch {
      body.textContent = `Could not open ${storeName(platform)}. Update Border Empires from the store when you can.`;
    } finally { update.disabled = false; }
  };
  actions.append(later, update);
  card.append(title, body, actions);
  prompt.append(card);
  document.body.append(prompt);
  update.focus();
  return prompt;
};

/** Checks the store once at launch; offline, sideloaded and unreleased builds stay silent. */
export const checkForNativeUpdate = async (deps: NativeUpdateDeps = defaultDeps): Promise<boolean> => {
  if (!deps.isNative()) return false;
  const platform = deps.platform();
  if (platform !== "android" && platform !== "ios") return false;
  // The App Store lookup defaults to the US storefront; ask the player's own first.
  const country = platform === "ios" ? storefrontCountry(deps.locale()) : undefined;
  let info: AppUpdateInfo;
  try {
    info = await deps.getInfo(country);
  } catch {
    if (!country) return false;
    try {
      info = await deps.getInfo();
    } catch {
      return false;
    }
  }
  if (!nativeUpdateIsAvailable(info)) return false;
  showNativeUpdatePrompt(platform, info, deps);
  return true;
};
