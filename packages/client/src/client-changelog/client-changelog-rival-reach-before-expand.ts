import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const RIVAL_REACH_BEFORE_EXPAND_ENTRY: ClientChangelogEntry = {
  createdAt: 1797283969015,
  introducedIn: "2026.12.14",
  title: "See a rival's reach before you expand into it",
  why: "Unclaimed land inside another House's reach only said Unclaimed. You learned it was theirs after Expand To had spent the manpower.",
  changes: [
    "Unclaimed land inside a rival's reach shows \"Inside <House> Reach\"",
    "Expand To's warning names the House whose reach it is"
  ]
};
