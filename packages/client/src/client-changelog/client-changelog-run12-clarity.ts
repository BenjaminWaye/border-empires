import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const RUN12_CLARITY_ENTRY: ClientChangelogEntry = {
  createdAt: 1798616060320,
  introducedIn: "2026.12.30",
  title: "Straight answers from sweeps, attacks and Waystations",
  why: "Players swept up deposits that then looked like plain forest, and attacks were refused without a reason.",
  changes: [
    "Survey Sweep says how many of its finds your Manifests can't identify yet.",
    "An attack on a tile that has gone out of sight says so.",
    "Wear on a Waystation find no longer closes the card, so Go there stays.",
    "Colonial Charter states what each town gets and costs, now and later.",
    "A place no way was found to says so instead of hiding Expand To.",
    "A Trade Nexus that would add no coin shows it as a warning.",
    "Long names in the Manifest tree take two lines.",
    "A drone report you have read stays closed after you open another screen.",
    "Tapping anywhere on a House Charge card keeps it.",
    "A town short of sedative biota points to the Manifest you can commission first, not a locked one.",
    "Worth doing now leaves out upgrades that would turn a town Unruly.",
    "A group attack says when some tiles' win chances are not known yet.",
    "A build short of a slot links to the Manifest for the building that gives one.",
    "The march window says when it strikes, the way there included, and a marching flag says how many tiles are left.",
    "A growing town says ahead of time how much sedative biota its next size needs.",
    "A House keeps to the truce price on its envoy's card, unless you attack it first.",
    "The Chronicle shows your score beside a rank change, and says when other Houses grew faster.",
    "Skip guide waits longer for the second tap."
  ]
};
