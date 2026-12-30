import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const POPUP_TAPS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798661488000,
  introducedIn: "2026.12.30",
  title: "Popups no longer take your taps",
  why: "Cards could land right where you were about to tap, and opened instead of what you aimed at.",
  changes: [
    "Your House's sealed charges, the drone report, the guide and the Integrity warning wait until you stop tapping, and let taps through for their first moment.",
    "House introductions also wait while you read a tile or place a building.",
    "The sealed charges step aside while you fight or pick a tile on the map.",
    "The guide and the drone report make room for a question such as \"Ends outside your reach\".",
    "The guide's first battle picks a camp your troops can walk to, when there is one nearby.",
    "The guide's Diplomacy steps start as soon as a House has contacted you, not only once you see its land.",
    "A Manifest order the server is slow to answer says so, instead of losing its tick without a word.",
    "An explanation with an Open button stays until you tap, so it can't vanish and let your tap buy what is behind it.",
    "On a phone, an unfed town's banner is shorter, so it covers less of the map beside it.",
    "The 2D map notice waits until the landing page and the first House's letter are closed, and makes way for the Chronicle.",
    "The guide asks for a flag only once there is an enemy it can reach.",
    "The guide no longer asks for a truce while your army marches on a rival.",
    "A town's Garrison button says when you are short of food for it.",
    "The Manifest says when you can afford the next one.",
    "The one-line explanations stay off drone reports, House Charges and questions you are reading."
  ]
};
