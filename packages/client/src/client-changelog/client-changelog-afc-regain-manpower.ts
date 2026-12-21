import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AFC_REGAIN_MANPOWER_ENTRY: ClientChangelogEntry = {
  createdAt: 1797880435841,
  introducedIn: "2026.12.21",
  title: "Regained AFCs no longer refill manpower",
  why: "Getting an AFC back after losing your last one added its whole manpower cap to your pool at once.",
  changes: [
    "A replacement, called-down or recaptured AFC raises your manpower cap, not your manpower",
    "Manpower fills toward the new cap at the normal refill rate"
  ]
};
