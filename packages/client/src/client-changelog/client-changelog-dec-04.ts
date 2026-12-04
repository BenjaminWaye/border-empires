import type { ClientChangelogEntry } from "./client-changelog-data.js";
import { NOV_29_CHANGELOG } from "./client-changelog-nov-29.js";

// Entries from 29 November on; client-changelog-data.ts is at its line limit, so new days append here.
export const NOV_29_ONWARD_CHANGELOG: ClientChangelogEntry[] = [
  ...NOV_29_CHANGELOG,
  {
    introducedIn: "2026.12.04",
    createdAt: 1796368832463,
    title: "Switch account before you land",
    why: "The Sector Contest landing card covers the whole screen, so Settings > Log Out was out of reach until you landed.",
    changes: [
      "The landing card and the waiting view show who is signed in, with a Switch account button",
      "Switch account logs out the same way as Settings; a guest sees Log out, with the usual warning for an unsaved empire",
      "Signing in with Google on the web now always lets you choose which Google account"
    ]
  },
  {
    introducedIn: "2026.12.04",
    createdAt: 1796375995883,
    title: "Your empire fell, and to whom",
    why: "The \"Your empire fell\" card said nothing about who brought your House down while you waited to Redeploy.",
    changes: [
      "The card names the House that took the most of your land in the last day, or the Insurgents",
      "After a second fall it names that fall's House, not the one before; a withdrawal names no one"
    ]
  },
  {
    introducedIn: "2026.12.04",
    createdAt: 1796377127937,
    title: "A lost attack no longer pops up over the map",
    why: "The Attack Beaten Back card covered the map on top of the Beaten back marker on the tile.",
    changes: [
      "A lost attack shows as Beaten back on its tile, and in the battle screen for a fight you watched"
    ]
  },
  {
    introducedIn: "2026.12.04",
    createdAt: 1796377230830,
    title: "Short a FOOD slot? One tap to a Farm Plot",
    why: "A build blocked with \"Need a free FOOD slot\", such as a Relay Beacon, said what was missing but not where to fix it.",
    changes: [
      "A \"Farm Plot in <town> ›\" link now sits beside the blocked build. Tap it to open the nearest town with a free plot, with Farm Plot already picked: press Place to build it",
      "The link shows only while you can afford a plot, and goes away once plots you have queued or are building will cover the shortfall",
      "Build lists show the same link under any building greyed for a FOOD slot"
    ]
  }
];
