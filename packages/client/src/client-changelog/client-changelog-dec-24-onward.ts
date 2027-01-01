import { BATTLE_FIRST_ENTRY } from "./client-changelog-battle-first.js";
import { NEW_HOUSE_PEACE_ENTRY } from "./client-changelog-new-house-peace.js";
import { POPUP_TAPS_ENTRY } from "./client-changelog-popup-taps.js";
import { WAYSTATION_BOTH_FINDS_ENTRY } from "./client-changelog-waystation-both-finds.js";
import { RUN11_CLARITY_ENTRY } from "./client-changelog-run11-clarity.js";
import { RUN12_CLARITY_ENTRY } from "./client-changelog-run12-clarity.js";
import { SHORTER_WAITS_ENTRY } from "./client-changelog-shorter-waits.js";
import { HYDROGARDEN_FIRST_ENTRY } from "./client-changelog-hydrogarden-first.js";
import { AI_ARMS_AND_ODDS_ENTRY } from "./client-changelog-ai-arms-and-odds.js";
import { BOMBARD_RAZES_BEACON_ENTRY } from "./client-changelog-bombard-razes-beacon.js";
import { COIN_INCOME_LIMITS_ENTRY } from "./client-changelog-coin-income-limits.js";
import { SINCE_LOOKED_TAPS_ENTRY } from "./client-changelog-since-looked-taps.js";
import { CROSS_FROM_AFAR_ENTRY } from "./client-changelog-cross-from-afar.js";
import { LEAN_MARCHES_ENTRY } from "./client-changelog-lean-marches.js";
import { FIRST_FIGHT_ENTRY } from "./client-changelog-first-fight.js";
import { CLEAR_ATTACK_WINDOW_ENTRY } from "./client-changelog-clear-attack-window.js";
import { WEAR_FOUND_CREST_ENTRY } from "./client-changelog-wear-found-crest.js";
import { GUIDE_CHARGES_ENTRY } from "./client-changelog-guide-charges.js";
import { ORB_EXPLORE_ENTRY } from "./client-changelog-orb-explore.js";
import { VISIT_RECAP_ENTRY } from "./client-changelog-visit-recap.js";
import { RUN10_CLARITY_ENTRY } from "./client-changelog-run10-clarity.js";
import { SLOW_FLAG_ENTRY } from "./client-changelog-slow-flag.js";
import { FIRST_WIN_ENTRY } from "./client-changelog-first-win.js";
import { WHILE_AWAY_ENTRY } from "./client-changelog-while-away.js";
import { REGION_ATTACK_ENTRY } from "./client-changelog-region-attack.js";
import { CHRONICLE_36_HOURS_ENTRY } from "./client-changelog-chronicle-36-hours.js";
import { CAPTURED_BEACON_REACH_ENTRY } from "./client-changelog-captured-beacon-reach.js";
import { LAST_SHOT_LABEL_ENTRY } from "./client-changelog-last-shot-label.js";
import type { ClientChangelogEntry } from "./client-changelog-data.js";
import { PLOTS_FULL_ENTRY } from "./client-changelog-plots-full.js";
import { AI_BREAKS_OUT_ENTRY } from "./client-changelog-ai-breaks-out.js";
import { WEAPONS_GROUND_ENTRY } from "./client-changelog-weapons-ground.js";
import { BUILDING_GROUND_ENTRY } from "./client-changelog-building-ground.js";
import { TOWN_UPKEEP_ENTRY } from "./client-changelog-town-upkeep.js";
import { RUN16_ENTRY } from "./client-changelog-run16.js";
import { REMEMBERED_BORDERS_ENTRY } from "./client-changelog-remembered-borders.js";
import { FIRST_CONTACT_ENTRY } from "./client-changelog-first-contact.js";
import { RUN13_MESSAGES_ENTRY } from "./client-changelog-run13-messages.js";
import { FOUND_TOWNS_ENTRY } from "./client-changelog-found-towns.js";
import { GOALS_IN_AHEAD_ENTRY } from "./client-changelog-goals-in-ahead.js";
import { GREAT_PROJECT_PART_REPEATS_ENTRY } from "./client-changelog-great-project-part-repeats.js";
import { FLAG_FILL_VISIT_ENTRY } from "./client-changelog-flag-fill-visit.js";
import { IM_DONE_ENTRY } from "./client-changelog-im-done.js";
import { MARCH_APPROVAL_ENTRY } from "./client-changelog-march-approval.js";
import { MODULE_LANDING_ENTRY } from "./client-changelog-module-landing.js";
import { PLOT_PICK_COIN_ENTRY } from "./client-changelog-plot-pick-coin.js";
import { PLAIN_INITIAL_BUTTON_ENTRY } from "./client-changelog-plain-initial-button.js";
import { SURVEY_BOUNTY_ENTRY } from "./client-changelog-survey-bounty.js";
import { WHOLE_ABSENCE_ENTRY } from "./client-changelog-whole-absence.js";
import { SWORN_HOUSES_MAY_FIGHT_ENTRY } from "./client-changelog-sworn-houses-may-fight.js";
import { TOWN_BUILD_GOALS_ENTRY } from "./client-changelog-town-build-goals.js";
import { TOWNS_UPGRADE_READY_ENTRY } from "./client-changelog-towns-upgrade-ready.js";
import { WIN_LOSS_MOMENTS_ENTRY } from "./client-changelog-win-loss-moments.js";

/** Entries from 2026-12-24 on, oldest first (kept out of client-changelog-data.ts for its line limit). */
export const DEC_24_ONWARD_CHANGELOG: ClientChangelogEntry[] = [
  COIN_INCOME_LIMITS_ENTRY,
  MARCH_APPROVAL_ENTRY,
  SWORN_HOUSES_MAY_FIGHT_ENTRY,
  CAPTURED_BEACON_REACH_ENTRY,
  PLOT_PICK_COIN_ENTRY,
  LAST_SHOT_LABEL_ENTRY,
  GREAT_PROJECT_PART_REPEATS_ENTRY,
  BOMBARD_RAZES_BEACON_ENTRY,
  AI_ARMS_AND_ODDS_ENTRY,
  IM_DONE_ENTRY,
  SURVEY_BOUNTY_ENTRY,
  FLAG_FILL_VISIT_ENTRY,
  WHOLE_ABSENCE_ENTRY,
  TOWNS_UPGRADE_READY_ENTRY,
  TOWN_BUILD_GOALS_ENTRY,
  PLAIN_INITIAL_BUTTON_ENTRY,
  MODULE_LANDING_ENTRY,
  GOALS_IN_AHEAD_ENTRY,
  WIN_LOSS_MOMENTS_ENTRY,
  FOUND_TOWNS_ENTRY,
  {
    createdAt: 1798393995684,
    introducedIn: "2026.12.27",
    title: "AI Houses open a contest on an AFC",
    why: "They used to start without one and could not build for their first day or two, so early rivals stood still.",
    changes: [
      "Every AI House now lands on an AFC at the start of a contest, like yours.",
      "A House that loses its AFC still pays for the next one."
    ]
  },
  {
    createdAt: 1798398253798,
    introducedIn: "2026.12.27",
    title: "Tips stay off the buttons, and Farm Plots show their price",
    why: "On a phone, tips and the guide card covered the things they pointed at, and one tap on Build Farm Plots spent manpower without saying how much.",
    changes: [
      "Tips no longer cover buttons or what a Waystation gave you.",
      "The guide card shrinks when it would cover the spot it points at.",
      "Build Farm Plots shows its manpower and counts plots already on the way.",
      "A refused or cancelled order gives back all its manpower, also when you hold more than your cap.",
      "A House you meet for the first time sends its envoy again.",
      "An attack its flag can't pay for because the flag is under attack now says so.",
      "The round button says Attacked, not Defend, when a tile is under attack.",
      "Tapping any part of a relic's ruin opens the relic.",
      "The build slider and the automatic garrison question fit a phone screen."
    ]
  },
  {
    createdAt: 1798405933308,
    introducedIn: "2026.12.27",
    title: "Other Houses can find you first",
    why: "You could play for days without another House ever speaking to you, because first contact only came when you found them.",
    changes: [
      "A House that sees your land first now sends you its first-contact card. It says who they are, not where.",
      "AI Houses fly scout drones, with the same charges, range and rewards as yours."
    ]
  },
  {
    createdAt: 1798407528648,
    introducedIn: "2026.12.27",
    title: "Loading quotes that make sense on their own",
    why: "Several loading quotes were cut from longer passages and meant little without them.",
    changes: [
      "The frontier sayings are now lines from the people whose world you are landing on.",
      "New lines cover the World Engine, the Insurgents and Duke Sable's rise.",
      "The Wardens quote now matches the lore: they turned on everything built with aether."
    ]
  },
  {
    createdAt: 1798439726707,
    introducedIn: "2026.12.28",
    title: "Relics, march costs and reach warnings fixed",
    why: "Reaching a relic could freeze your next orders, and marches cost far more than quoted.",
    changes: [
      "Claiming the edge of a relic no longer holds up your expansions and garrisons until you reload.",
      "Expand To warns you when the tile beside your land is beyond your reach.",
      "The march sheet counts the three-tile-wide strip a march claims, so its manpower cost is closer to what you pay."
    ]
  },
  {
    createdAt: 1798446597689,
    introducedIn: "2026.12.28",
    title: "Overnight losses, long detours and plainer envoys",
    why: "You could lose a town overnight and never be told, and an expansion could turn into a far longer march without asking.",
    changes: [
      "The Chronicle opens at login with what happened while you were away, losses included, before any other card.",
      "Expand To waits for your approval when the way there turns out to cost much more than agreed.",
      "Other Houses' first messages are livelier and say what they want. Swear fealty is now Support their claim, with a line on what it means.",
      "Survey Sweep marks what it found for a minute, on the 2D map too, and says so when it finds nothing."
    ]
  },
  {
    createdAt: 1798453013121,
    introducedIn: "2026.12.28",
    title: "What a march was worth",
    why: "A won fight should show what it did for your standing, and nothing big should happen on a stray tap.",
    changes: [
      "A finished march says how much score its land adds once garrisoned.",
      "The rank note names the House you passed.",
      "Building several Farm Plots at once asks first.",
      "The attack sheet says when attacking a House ends the truce it is offering you.",
      "A fight's result on the map says what it cost or won, and names a camp you took.",
      "The I'm done card counts the fights you won and their coin.",
      "Attacked shows you the fight instead of opening a menu over it.",
      "Closing a discovery tip leaves its place ringed for a while.",
      "The guide's Expand To step marks land inside your reach.",
      "An expansion that has to wait says who holds the place, if someone does.",
      "On the 2D map, a planned drone flight shows its route and numbered stops.",
      "The Manifest opens on the guide's pick.",
      "The AFC lists its later upgrades, so you can plan ahead.",
      "The I'm done card says when you can afford your next Manifest.",
      "A claimed Waystation nobody has opened shows on the big button and under Ahead.",
      "Aether Bridge highlights only shores it can reach, and says why when it can't. Its card no longer covers the map on phones.",
      "Ranks lists the Houses right above and below you, wherever you stand.",
      "The drone's report no longer covers the goodbye card or a deal you are making.",
      "The goodbye card remembers the whole visit, even if you look away for a few minutes.",
      "Abandon is harder to hit by accident: its confirm is no longer gold, and a tap just as the buttons move is ignored.",
      "The Chronicle calls Insurgents by their name.",
      "First-contact cards no longer arrive one straight after another."
    ]
  },
  {
    createdAt: 1798461224000,
    introducedIn: "2026.12.28",
    title: "Aether shots, beacons and flag limits",
    why: "You had to count your Aether Tower's shots yourself, and a full set of flags was only mentioned after you confirmed.",
    changes: [
      "The Aether list shows how many tower shots you have left there.",
      "The Aether Tower says it is what casts your Aether abilities.",
      "Bringing down a Relay Beacon says so on the map.",
      "Stage Muster says when all your flags are in use, before you confirm.",
      "Center on an alert closes the screen over the map, so you see the place.",
      "Accepting an envoy's truce says your answer was sent, not that you offered one.",
      "A double tap that opens the Manifest no longer commissions by accident.",
      "Colonial Charter says what its Incubation Engine does and that it takes a build plot.",
      "The Under attack banner also counts the tiles you take from your attackers.",
      "Land and towns a Relay Beacon brings in count in the Chronicle and on the I'm done card.",
      "The I'm done card shows unspent manpower at the top.",
      "The guide's Insurgent camp is easier to tap, and says when its free flight waits for your drone.",
      "On phones the guide card moves off the tile it asks you to tap.",
      "The guide asks for a Relay Beacon before a Farm Plot when it would bring food into reach.",
      "Extra and Double stay picked when you switch between This tile and All connected.",
      "Your own attack comes first: if a flag's orders spend its manpower on the way, the attack waits for the flag to refill instead of failing, and the flag holds its own attacks meanwhile.",
      "Attack Region says when you don't hold enough manpower for the whole attack.",
      "Aether Condensers and Titanium and Umbrite Works say they supply a slot, instead of listing it as upkeep.",
      "Aether Wall pressed away from your border lights up the border tiles it can start from, instead of refusing.",
      "New players' attack odds and truce prices count the technologies and AFC upgrades they buy in their first session. Until they reconnected, the numbers left them out.",
      "The guide sees that your troops are marching to the Insurgent camp, instead of asking for the march again.",
      "A relic's card no longer opens under the top bar on phones.",
      "A flag marching with manpower set aside keeps it for its target: other attacks take from your other flags in range first.",
      "Land won inside a rival's reach now says whose reach blocks the garrison, and no longer offers a Relay Beacon that can't help. A march's score line counts only tiles you can garrison.",
      "No more Action blocked message when two of your own flags reach for the same tile.",
      "Expand To no longer plans, and prices, a route straight across sea and mountains you explored in an earlier session.",
      "Expand To says how many tiles of a route are unexplored, as its price may change there.",
      "First contact cards ignore a tap that lands as they open, and show the House in the colour used everywhere else.",
      "Accepting the truce on a First contact card works when that House already has another offer waiting: it replaces it.",
      "Show on map on a First contact card puts away the open tile panel.",
      "The guide says what a Farm Plot costs while you can't pay for it yet.",
      "Expand To plans round unexplored sea and mountains, as marches do, so its price jumps far less. Where no land leads, it says so.",
      "Tapping a town's name plate opens the town, not the ground behind it.",
      "A town's name plate fades while it lies over a tile the guide is pointing at.",
      "If you drop back after the game announced a better rank, it says that too.",
      "A dark-coloured House's relic marker and card can be read.",
      "The guide's Expand To step marks a tile more often, so Show me is there.",
      "Tapping Reveal on a Manifest you don't have yet no longer leaves the tree.",
      "After a night away the Chronicle opens with what came in, even when nobody attacked.",
      "A march on a town no longer spends all its manpower on the tile in front: it keeps most for the town, and the sheet says how much.",
      "Your AFC's free Forts can be queued without a Titanium slot, and no longer list one as upkeep.",
      "Automatic garrisons say what each one costs, and Set every town waits longer for the second press.",
      "Finding the desert or tundra your House Charge names is announced, and its tiles carry the name.",
      "The Resources lens shows every deposit you have found, not only the ones in sight.",
      "A march's result stays on screen longer and no longer runs off the edge of a phone.",
      "A march short of manpower pays for land on its way from what its flag holds beyond the attack, rather than waiting.",
      "Manifests say what each ability they unlock does.",
      "The Town Captured card says how much food the town takes.",
      "The guide marks land beyond your reach once none inside it is free.",
      "On phones the Under attack banner shows all its counts, and nothing covers the card while you aim an ability.",
      "The Build bar says the price beside its button, and See the whole world waits longer for your tap.",
      "Opening a waystation shows pictures of what you got. Press one for its name, and to wear a look you found.",
      "The lost AFC card says at once when no landing site is clear.",
      "First contact cards wait until your own attacks have landed.",
      "A House with no room for another supply agreement offers a truce instead of a trade.",
      "The Chronicle keeps a resource clue after you commission its Manifest, until you find a deposit.",
      "Aiming an Aether Wall keeps the tile you picked while your claims go on.",
      "The guide card keeps off Waystation, upgrade, march result, relic and House Charge cards on the map.",
      "A Manifest's card says what each building it unlocks gives you, and on phones the tree has more room.",
      "The Map screen shows everything you have explored, also after signing in again.",
      "When the way to an Expand To target turns out longer, the notice says how many tiles it is now, and Approve new route shows its price.",
      "The Ends outside your reach question says Relay Beacons extend your reach, and the guide no longer asks you to expand past it.",
      "An envoy's truce says how long it lasts before you accept it.",
      "The Explore button comes back as soon as you close a tile's sheet, instead of a few seconds later.",
      "The Economy screen says when you haven't explored any deposit of a resource yet, instead of offering to find one.",
      "After losing your AFC, the suggested landing site spares your own buildings when it can."
    ]
  },
  CHRONICLE_36_HOURS_ENTRY,
  REGION_ATTACK_ENTRY,
  SINCE_LOOKED_TAPS_ENTRY,
  CROSS_FROM_AFAR_ENTRY,
  LEAN_MARCHES_ENTRY,
  FIRST_FIGHT_ENTRY,
  WHILE_AWAY_ENTRY,
  HYDROGARDEN_FIRST_ENTRY,
  CLEAR_ATTACK_WINDOW_ENTRY,
  FIRST_WIN_ENTRY,
  SLOW_FLAG_ENTRY,
  WEAR_FOUND_CREST_ENTRY,
  GUIDE_CHARGES_ENTRY,
  ORB_EXPLORE_ENTRY,
  RUN10_CLARITY_ENTRY,
  SHORTER_WAITS_ENTRY,
  RUN11_CLARITY_ENTRY,
  RUN12_CLARITY_ENTRY,
  PLOTS_FULL_ENTRY,
  WAYSTATION_BOTH_FINDS_ENTRY,
  {
    createdAt: 1798584821276,
    introducedIn: "2026.12.29",
    title: "Less to read, and an honest \"I'm done\"",
    why: "The game should show you what things do, not explain them at length.",
    changes: [
      "Buildings, tiles, abilities and tips say it in one short line. Build rows with icons have no paragraph.",
      "The round button offers a Relay Beacon, open land in reach and ungarrisoned deposits before it says \"I'm done\".",
      "Finding a desert or tundra your House asked about shows its name and size."
    ]
  },
  VISIT_RECAP_ENTRY,
  RUN16_ENTRY,
  REMEMBERED_BORDERS_ENTRY,
  FIRST_CONTACT_ENTRY,
  RUN13_MESSAGES_ENTRY,
  POPUP_TAPS_ENTRY,
  TOWN_UPKEEP_ENTRY,
  BUILDING_GROUND_ENTRY,
  WEAPONS_GROUND_ENTRY,
  NEW_HOUSE_PEACE_ENTRY,
  BATTLE_FIRST_ENTRY,
  AI_BREAKS_OUT_ENTRY
];
