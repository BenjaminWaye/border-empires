import type { ClientChangelogEntry } from "./client-changelog-data.js";
import { FEALTY_ONLY_ENTRY } from "./client-changelog-fealty-only.js";
import { FEALTY_SURVIVAL_ENTRY } from "./client-changelog-fealty-survival.js";
import { F15_R4_SWEEP_ENTRY } from "./client-changelog-f15-r4-sweep.js";
import { EXPLAIN_FIRST_SIGHT_ENTRY } from "./client-changelog-explain-first-sight.js";
import { STARTING_COLOUR_ENTRY } from "./client-changelog-starting-colour.js";
import { TWO_D_NOTICE_AUTO_DISMISS_ENTRY } from "./client-changelog-2d-notice-auto-dismiss.js";
import { DRONE_REFILL_ON_TOWN_ENTRY } from "./client-changelog-drone-refill-on-town.js";
import { FIRST_SESSION_NUDGES_ENTRY } from "./client-changelog-first-session-nudges.js";
import { INTEGRITY_TAKE_HOLE_ENTRY } from "./client-changelog-integrity-take-hole.js";
import { INTEGRITY_RIBBON_TIP_ENTRY } from "./client-changelog-integrity-ribbon-tip.js";
import { REACH_WARNING_EXPAND_ENTRY } from "./client-changelog-reach-warning-expand.js";
import { HUD_FOLLOWUPS_ENTRY } from "./client-changelog-hud-followups.js";
import { VICTORY_NUMBER_GROUPING_ENTRY } from "./client-changelog-victory-number-grouping.js";
import { AFC_SCREEN_TIDY_ENTRY } from "./client-changelog-afc-screen-tidy.js";
import { OPEN_SECTOR_LANDING_ENTRY } from "./client-changelog-open-sector-landing.js";
import { SECTOR_ORDER_VISIBILITY_ENTRY } from "./client-changelog-sector-order-visibility.js";
import { OPEN_SECTOR_GALAXY_CREDIT_ENTRY } from "./client-changelog-open-sector-galaxy-credit.js";
import { GALAXY_SECTOR_MAP_ENTRY } from "./client-changelog-galaxy-sector-map.js";

export const NOV_29_CHANGELOG: ClientChangelogEntry[] = [
  {
    introducedIn: "2026.11.29",
    createdAt: 1795978453828,
    title: "No more \"Maybe your empire is in ruins\"",
    why: "Losing your last AFC drops income to zero, and a guess-popup with a Respawn button that only reloaded the page covered the real screen.",
    changes: [
      "Zero income no longer opens a popup",
      "Losing your last AFC shows only \"Your last AFC has been lost\", with its landing, fight-on and withdraw choices"
    ]
  },
  {
    introducedIn: "2026.11.29",
    createdAt: 1795984650488,
    title: "You choose when to redeploy",
    why: "Losing your last land dropped your House somewhere new straight away, with no say in it.",
    changes: [
      "Losing all your land shows \"Your empire fell\" with a Redeploy button",
      "Your House lands only when you press Redeploy, not on its own or when you sign in again",
      "If no landing site is free, the press is refused; try again shortly",
      "The \"Your Empire Fell\" email now arrives when you're knocked out, not after you land"
    ]
  },
  {
    introducedIn: "2026.11.29",
    createdAt: 1795984733040,
    title: "Sector Map",
    why: "With more than one Sector Contest to play in, a list gave no sense of where to go or what each one was like.",
    changes: [
      "With two or more Sector Contests, choose where to land on a map of the frontier",
      "Each sector's card shows its day, landing manpower and top five Houses",
      "Land here on another sector lands you there without asking again",
      "Settings: Sectors opens the map when there is a choice, else My sectors; your House stays where you left it"
    ]
  },
  FEALTY_ONLY_ENTRY,
  {
    introducedIn: "2026.11.29",
    createdAt: 1795986373609,
    title: "Spawn distances count the map's wrap",
    why: "Spawn placement measured distance without wrapping round the map, so a site beside the edge looked far from an empire just across it.",
    changes: [
      "New players no longer land beside an empire on the far side of the map's edge"
    ]
  },
  EXPLAIN_FIRST_SIGHT_ENTRY,
  { ...F15_R4_SWEEP_ENTRY, createdAt: 1795986422950 },
  {
    introducedIn: "2026.11.30",
    createdAt: 1796026694120,
    title: "Land near a rival House",
    why: "Joining a running contest put you as far from every House as the map allowed, so new Houses met no one in their first session.",
    changes: [
      "Joining a running contest lands you 20-35 tiles from the nearest AI House, never inside anyone's reach",
      "With no AI House on the map you still land as far from every empire as possible"
    ]
  },
  {
    introducedIn: "2026.11.30",
    createdAt: 1796033438743,
    title: "Redeploy lands near a rival House too",
    why: "After a knock-out, Redeploy still put your House as far from every empire as the map allowed, unlike a new join.",
    changes: [
      "Redeploying after a knock-out lands you 20-35 tiles from the nearest AI House, the same as joining"
    ]
  },
  { ...STARTING_COLOUR_ENTRY, createdAt: 1796034123317, },
  FEALTY_SURVIVAL_ENTRY,
  { ...TWO_D_NOTICE_AUTO_DISMISS_ENTRY, createdAt: 1796035016484, },
  {
    introducedIn: "2026.11.30",
    createdAt: 1796038416508,
    title: "Your hosted sectors' boards load in one request",
    why: "The sector list fetched the board of every hosted sector you belong to from each sector's own server, which does not hold up once there are many sectors.",
    changes: [
      "The hosting service now sends each open hosted sector's House count and standings with your list of sectors",
      "Only a sector it has not read yet is fetched from that sector's own server"
    ]
  },
  { ...DRONE_REFILL_ON_TOWN_ENTRY, createdAt: 1796069238926, },
  {
    introducedIn: "2026.11.30",
    createdAt: 1796069382194,
    title: "Deals need contact",
    why: "You could offer truces, fealty and trades to Houses you had never met, so AI Houses swore fealty to strangers.",
    changes: [
      "Houses you haven't met still show in Diplomacy with their size, but read \"Meet them first\" instead of opening a deal",
      "See a House's land, or fight it, before offering it a truce, fealty or a trade; answering an offer it sent you still works"
    ]
  },
  { ...FIRST_SESSION_NUDGES_ENTRY, createdAt: 1796075082985, },
  { ...INTEGRITY_TAKE_HOLE_ENTRY, createdAt: 1796161453842, },
  { ...REACH_WARNING_EXPAND_ENTRY, createdAt: 1796161460449, },
  {
    introducedIn: "2026.12.02",
    createdAt: 1796166835955,
    title: "Scout reports name Insurgents",
    why: "A scout drone's report listed Insurgent camps as \"Defense\" under a shield, which matched nothing else in the game.",
    changes: ["The report's chip reads Insurgents and shows the raised fist stamped on their land"]
  },
  {
    introducedIn: "2026.12.02",
    createdAt: 1796166864615,
    title: "Guide keeps off the button it points at",
    why: "On the Diplomacy deal screen the guide card sat on Truce 12h, the button it asked you to pick.",
    changes: [
      "Over a screen or panel, the guide card moves to the other side while it covers the outlined button, and returns once it doesn't",
      "On the map it also moves off the outlined HUD button"
    ]
  },
  { ...INTEGRITY_RIBBON_TIP_ENTRY, createdAt: 1796166934996, },
  {
    introducedIn: "2026.12.02",
    createdAt: 1796218778651,
    title: "Fight results, march odds, town coin",
    why: "Playtesters took Insurgent camps and only found out from the Chronicle; a march promised 81% where the roll was 37%; a town's coin didn't move when its Manufactory finished; nothing said how to meet a House.",
    changes: [
      "A fight that ends while another order is on its way still shows its result card and Victory marker, and files under the flag that paid",
      "The March sheet's win chance only rises with manpower where extra manpower changes the roll",
      "A finished economic building updates your towns' coin and food straight away",
      "Unmet Houses say how to meet them: find their land"
    ]
  },
  { ...HUD_FOLLOWUPS_ENTRY, createdAt: 1796286903602 },
  { ...VICTORY_NUMBER_GROUPING_ENTRY, createdAt: 1796287085065 },
  {
    introducedIn: "2026.12.03",
    createdAt: 1796330016804,
    title: "Captured relics get garrisoned",
    why: "On staging every captured relic sat ungarrisoned, so none ran and none showed up for other Houses; the relic card said Garrison to activate with no way to do it.",
    changes: [
      "AI Houses now garrison the relics they capture inside their reach, so those relics run and other Houses see them",
      "The relic card, on capture or from View relic installation, has a Garrison now button, says when a garrison is on its way, and says when the relic is outside your reach"
    ]
  },
  {
    introducedIn: "2026.12.02",
    createdAt: 1796243894101,
    title: "Your empire fell, said plainly",
    why: "A House knocked out while its player was away loaded to \"Map sync stalled\" under the \"Your empire fell\" card, so a defeat read as a loading bug.",
    changes: [
      "With no land left, the loading screen gives way to the \"Your empire fell\" card",
      "The card says what Redeploy does"
    ]
  },
  {
    introducedIn: "2026.12.04",
    createdAt: 1796380119408,
    title: "Your empire fell, on sign-in too",
    why: "A House knocked out while its player was offline still signed in to \"Map sync stalled\" under the \"Your empire fell\" card, with no word on who took the land.",
    changes: [
      "Signing in with no land left goes straight to the \"Your empire fell\" card",
      "The card names the House that took your land"
    ]
  },
  { ...AFC_SCREEN_TIDY_ENTRY, createdAt: 1796334655404 },
  { ...SECTOR_ORDER_VISIBILITY_ENTRY, createdAt: 1796364005972 },
  { ...OPEN_SECTOR_LANDING_ENTRY, createdAt: 1796364036708 },
  { ...OPEN_SECTOR_GALAXY_CREDIT_ENTRY, createdAt: 1796364541961 },
  { ...GALAXY_SECTOR_MAP_ENTRY, createdAt: 1796365155658 },
];
