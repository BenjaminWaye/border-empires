import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const MARCH_RESULTS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797714517941,
  introducedIn: "2026.12.19",
  title: "Marches report their result",
  why: "A won march ended on \"Reached\" with no word of what it took or what it cost.",
  changes: [
    "When a march ends, the map shows tiles won and manpower spent",
    "A march that stops short or loses ground says so on the alert card, with the target it missed",
    "Losing a marching flag says so: \"Lost your flag at (x, y)\"",
    "Losing an AFC gets its own alert: \"Lost your AFC at (x, y)\""
  ]
};
