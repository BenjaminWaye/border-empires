import { INSTALLATION_ICON_CROPS } from "./installation-icon-crops.js";

export const SIEGE_INSTALLATION_ART_VERSION = "20261212-open-artillery-final";
const filenames: Readonly<Record<string, string>> = {
  SIEGE_BATTERY: "siege-battery-overlay.svg",
  SIEGE_TOWER: "siege-tower-overlay.svg",
  DREAD_TOWER: "dread-tower-overlay.svg"
};
export const siegeArtUrl = (kind: string): string | undefined => {
  const filename = Object.prototype.hasOwnProperty.call(filenames, kind) ? filenames[kind] : undefined;
  return filename ? `/overlays/${filename}?v=${SIEGE_INSTALLATION_ART_VERSION}` : undefined;
};
export const siegeMenuCrops = (): typeof INSTALLATION_ICON_CROPS => Object.fromEntries(
  Object.entries(INSTALLATION_ICON_CROPS).map(([url, crop]) => [`${url}?v=${SIEGE_INSTALLATION_ART_VERSION}`, crop])
);
