import type { ClientChangelogEntry } from "./client-changelog-data.js";
import { NOV_29_CHANGELOG } from "./client-changelog-nov-29.js";
import { SPACE_SECTOR_MAP_ENTRY } from "./client-changelog-space-sector-map.js";
import { MUSTER_ALLIED_GROUND_ENTRY } from "./client-changelog-muster-allied-ground.js";
import { FLAG_ORDERS_CHANGELOG } from "./client-changelog-flag-orders.js";
import { HOSTING_SUBSCRIPTION_ENTRY } from "./client-changelog-hosting-subscription.js";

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
  },
  {
    introducedIn: "2026.12.04",
    createdAt: 1796377421837,
    title: "Clearer manpower gains",
    why: "The \"+50 manpower\" label over a captured muster flag was cut off at the edges, and the manpower orb didn't react.",
    changes: [
      "Muster capture labels like +50 manpower are now a badge sized to fit the whole label, on the 3D and 2D maps; the 3D −657 pop capture label uses the same badge",
      "Capturing a muster flag makes the manpower orb pulse green with a +50 MP chip; losing one shakes it red"
    ]
  },
  {
    introducedIn: "2026.12.04",
    createdAt: 1796379648373,
    title: "Battle preview for Insurgent camps",
    why: "Launch Attack on an Insurgent camp fired straight away, with no battle preview and no win chance, though the camp can beat you back.",
    changes: [
      "Launch Attack on an Insurgent camp now asks before attacking, with your win chance; from the action bar it opens the battle preview",
      "The battle preview names the Insurgents as the defender",
      "The guide's camp attack step points at the confirm button once it opens"
    ]
  },
  {
    introducedIn: "2026.12.04",
    createdAt: 1796416857488,
    title: "Town captures no longer take over the screen",
    why: "Every town you took opened a full-screen card in the middle of whatever you were doing.",
    changes: [
      "Only your first town capture opens the full card",
      "After that, a captured town's map nameplate offers the card instead: tap its Not garrisoned › tag, or the fist badge on a garrisoned town",
      "The Towns list notes \"Captured: open for report\" on that town; its row opens the card too",
      "The offer goes once you open it or lose the town; the Not garrisoned tag stays until you garrison it"
    ]
  },
  {
    introducedIn: "2026.12.04",
    createdAt: 1796380119408,
    title: "Your empire fell, on sign-in too",
    why: "A House knocked out while its player was offline still signed in to \"Map sync stalled\" under the \"Your empire fell\" card.",
    changes: [
      "Signing in with no land left goes straight to the \"Your empire fell\" card, already naming who took your land"
    ]
  },
  {
    introducedIn: "2026.12.04",
    createdAt: 1796422578845,
    title: "House Charges use the whole screen",
    why: "On a short laptop screen the charge cards squeezed under the top buttons and lost their art and quotes.",
    changes: [
      "On desktop the charge cards cover the top buttons too and sit centred on screen",
      "Cards keep their art and quotes on shorter screens"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796458034918,
    title: "AI Houses fight the Insurgents",
    why: "An AI House bordered only by Insurgents never raised a muster flag, so it never attacked them.",
    changes: [
      "AI Houses now raise a muster flag on an Insurgent border and attack from it",
      "AI Houses with Expansion Doctrine now expand at its discounted price"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796474568975,
    title: "Lighter fog in 3D",
    why: "The fog over unexplored and remembered land used most of the graphics card's time, so 3D ran hot on laptops.",
    changes: [
      "The 3D fog and storm take about half the graphics work they did, with the same look"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796475207564,
    title: "Expand To costs more far from home",
    why: "Expand To's price grew with how much frontier you held, not with how far you reached.",
    changes: [
      "Expand To costs 10 manpower within 3 tiles of your nearest town, AFC or dock, then 5 more per tile",
      "Holding a lot of frontier no longer makes Expand To dearer",
      "A dock or Aether bridge hop costs 10, priced from where it lands",
      "Expansion Doctrine now halves the extra cost per tile",
      "Menus, marches and waypoint plans show each tile's own price",
      "AI Houses weigh the price and prefer claims close to home"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796496964810,
    title: "Scout drones fly over rival land",
    why: "A rival's border turned the drone back, so the land you most wanted to see was the one place it could not go.",
    changes: [
      "Your scout drone now flies over any House's land and shows what is there",
      "Each House it crosses is told foreign scouts were sighted over its land",
      "Only unclaimed and Insurgent towns give back a drone charge when found, not towns another House holds"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796497833309,
    title: "3D runs cooler",
    why: "The 3D map redrew at the screen's full refresh rate, 144 or more times a second on fast screens, even with nothing moving, so laptops ran hot.",
    changes: [
      "The 3D map draws about 60 evenly spaced frames a second while you pan, zoom or point",
      "It drops to about 30 when the view is still"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796500519652,
    title: "Fortification Patterns builds Forts without the Titanium Forge Module",
    why: "The Bastion II card promised Forts without the Titanium Forge Module, but Forts still needed the module installed on an AFC.",
    changes: [
      "With Fortification Patterns, the Fort tier opens with no Titanium Forge Module researched or installed",
      "Titanium and Thunder Bastions still need their own tech, researched or installed",
      "AI Houses with Fortification Patterns now build Forts too"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796500742737,
    title: "Garrison + build no longer gets stuck after a server update",
    why: "A garrison + build could lose its garrison, for example in a server update. The tile then stayed on \"Build already queued\" until a reload: the build never started, it could not be cancelled, and no other build was allowed there.",
    changes: [
      "A garrison + build whose garrison has not started after 30 seconds is cleared, with a note in the feed",
      "The tile then takes builds again"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796502444872,
    title: "Hills sit smoothly in the fog",
    why: "Remembered hills under the 3D fog showed as flat patches with hard outlines wherever they rose through the mist.",
    changes: [
      "Hill tops in fogged land blend into the mist around them",
      "No more pale and dark outlines round hills in remembered land"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796504570778,
    title: "Held charges stand out",
    why: "It was hard to tell which charges you were holding, and the charge you did not keep stayed in the deck after the choice closed.",
    changes: [
      "A held charge is stamped Held and its card glows green; a broken one is stamped Broken until you retake it",
      "Your profile and the card say Broken, not Lost, for a charge you can still retake",
      "The charge you did not keep leaves the deck once the choice closes"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796501184704,
    title: "Click around the minimap",
    why: "A click on the minimap opened the world map instead of moving the view.",
    changes: [
      "Click the minimap to move the view there; drag to sweep across",
      "Zoom all the way out for the whole-world map",
      "A touch tap on the minimap still opens the world map"
    ]
  },
  { ...SPACE_SECTOR_MAP_ENTRY, createdAt: 1796421501457 },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796504494745,
    title: "The fog remembers after a restart",
    why: "After a server update, farmland, structures and waystations you had already seen disappeared from the fog until you looked at them again.",
    changes: [
      "Resources, towns, structures and docks you have seen stay in your fog after a server update, a reload or on another device",
      "They show as you last saw them, not as they are now"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796507427621,
    title: "Upgrade button sits under City ready",
    why: "On phones a town that read City ready showed no way to upgrade: the button was at the very bottom of the town panel, out of sight.",
    changes: [
      "On phones Upgrade sits right under the growth bar, with its cost or what is missing beside it"
    ]
  },
  {
    introducedIn: "2026.12.05",
    createdAt: 1796510802393,
    title: "One relic pointer at a time",
    why: "Every rival relic off screen got its own pointer at the edge of the map, and on phones they stacked up over the land.",
    changes: [
      "Only the closest relic you have not looked at yet gets a pointer",
      "The pointer is just the relic's icon; tap it for the name, House and how far it is",
      "Once you have brought a relic into view, its pointer is gone for good",
      "The minimap still marks every relic"
    ]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796553301381,
    title: "Held the Line means the garrisons held",
    why: "The Chronicle judged a defence by total tiles lost, so shedding frontier could read as a siege and a broken core could read as holding.",
    changes: [
      "Held the Line now means at least two in three attacks on garrisoned land were thrown back",
      "The line says how many attacks on the garrisons were thrown back and how many got through"
    ]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796553922058,
    title: "Cities arrive with a fanfare",
    why: "Growing a town into a City changed a lot, but the moment passed with only a feed line.",
    changes: [
      "A town becoming a City, Great City or Metropolis plays its own fanfare over the music as it rebuilds, and throws a burst of confetti the moment the new city stands",
      "No confetti if your device asks for reduced motion",
      "Silent while the game's sound is off"
    ]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796553396141,
    title: "Short of biota? Build a Vivarium",
    why: "A City short of luxury biota with none on your land pointed at faraway deposits, and suggested a Vivarium even when every build plot was taken.",
    changes: [
      "With no biota of your own to develop, the town screen leads with Build a Vivarium",
      "It says when a plot must be claimed and garrisoned first, or, once every plot is built, a building removed to make room",
      "Census Office opens straight from that line"
    ]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796553599304,
    title: "See your AFC Module land",
    why: "After unlocking an AFC Module in the Manifest, the module landed on your AFC behind the still-open Manifest, so you rarely saw it arrive.",
    changes: [
      "Unlocking an AFC Module closes the Manifest and shows the module landing on your AFC (on the flat 2D map, the AFC icon pulses instead)"
    ]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796556550380,
    title: "A new title screen",
    why: "The first screen was a sign-in form, so new players saw a list of accounts before they knew what the game was.",
    changes: [
      "Opening the game shows what Border Empires is, over a view of a real Sector map",
      "Play now is the big button right on that screen",
      "Sign in or create an account opens the usual sign-in options, and the game remembers that choice next time"
    ]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796569483143,
    title: "No old popups after an update",
    why: "After a server update, open games reconnected and replayed old Waystation Activated cards, and truce offers you had hidden came back over the map.",
    changes: [
      "A waystation card only pops for an activation from the last 15 minutes; older ones stay in your Chronicle",
      "Truce and fealty offers you hide stay hidden on this device through reconnects and reloads (answer them in Diplomacy)"
    ]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796577224333,
    title: "Every Sector has a number",
    why: "Running contests had no number and the always-running sector was called the free sector, so on Discord nobody could say which Sector they meant.",
    changes: [
      "The always-running sector is now the Imperial Sector, and each contest carries its Sector number from the day it starts, e.g. Sector #043 · Imperial Sector",
      "A won Sector keeps that number in Space View, so the map, Discord and your Holdings name the same place",
      "Sector numbers are now written Sector #001 everywhere; the numbers of Sectors already won do not change",
      "Each Imperial Sector contest gets its own Discord channel named after its number, e.g. #sector-043-imperial, so one contest's daily reports never mix with the next one's"
    ]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796577420701,
    title: "Orbital Drop Clearance: a free AFC anywhere you've explored",
    why: "Dominion's tier III upgrade only widened town reach by one tile, which rarely changed what you did next.",
    changes: [
      "Orbital Drop Clearance replaces Provincial Survey Array as Dominion's tier III upgrade; if you picked Provincial Survey Array, you now have the free AFC instead",
      "Call down one free AFC on any land you've explored, including fogged land. Tap the tile, then Call down free AFC",
      "It lands at once on empty land with a clear 3×3 footprint and no other House's land under it, and claims the open ground around it like any new AFC",
      "Towns reach 3 tiles again; land you already hold stays yours"
    ]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796581776422,
    title: "The Sector Contest card's close button works again",
    why: "The × on the Sector Open card did nothing: the card's text area sat on top of it and caught the click.",
    changes: ["The × on the Sector Contest card responds again, taking you to the waiting screen as Wait for the next contest does"]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796587756372,
    title: "AI Houses use Orbital Drop Clearance",
    why: "AI Houses that picked Orbital Drop Clearance never called down their free AFC, so the upgrade did nothing for them.",
    changes: ["An AI House with the upgrade now calls down its free AFC on open, explored land just past its border"]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796596337668,
    title: "Town plates: capture report gets its own icon",
    why: "The tap-to-see capture report used the raised fist, which already means a recently captured town whose growth is paused.",
    changes: ["An unread capture report on a town's plate is now a sealed scroll", "On a town's plate, the raised fist only marks a recently captured town whose growth is paused"]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796593927710,
    title: "Cleaner House Charge area on the map",
    why: "Show on map covered a charge's area in hatched and dotted squares that broke into patches and sank into hills.",
    changes: [
      "Each tile in the area now gets one small marker: a gold diamond where you still need to garrison, a green diamond where you have, a faint dot on land you don't hold",
      "The gold outline around the area stays visible over hills"
    ]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796596358153,
    title: "Aether Bridge reaches 10 sea tiles",
    why: "Bridges could cross only 4 tiles of sea, too short for most straits between islands.",
    changes: ["Aether Bridge now crosses up to 10 sea tiles (was 4)"]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796596170966,
    title: "Forts guard two tiles out",
    why: "A Fort's perimeter only reached its 8 neighbours, while a Titanium Bastion's reached two tiles out.",
    changes: ["A Fort's perimeter now reaches two tiles out, like a Titanium Bastion, with the same strength as before; Palisades still cover only their neighbours"]
  },
  {
    introducedIn: "2026.12.07",
    createdAt: 1796630879196,
    title: "Fort descriptions show their perimeter",
    why: "Fort and Bastion descriptions gave only the fort tile's own defense, not how far or how strongly they guard the tiles around them.",
    changes: ["The Fortify tier picker and each fort's description show its perimeter strength and reach, e.g. Fort ×1.50, 2 tiles out"]
  },
  {
    introducedIn: "2026.12.07",
    createdAt: 1796631231214,
    title: "Block and report in House messages",
    why: "A ruler who got abusive messages had no way to stop them or tell us.",
    changes: [
      "Block a House from its Messages tab: its messages are hidden from you and neither of you can message the other; Unblock undoes it",
      "Report a House, or one of its messages with the ⚑ flag, as abusive, spam or other; reports go to us for review",
      "Each thread shows the no-abuse rule with a link to the Terms"
    ]
  },
  {
    introducedIn: "2026.12.07",
    createdAt: 1796629786963,
    title: "Groundwork for the shop",
    why: "Claim the title of Count will be sold in a small web shop. Nothing is on sale yet.",
    changes: [
      "A Shop button under Settings, Account lists Claim the title of Count with its price and what it contains, on the web only",
      "Buying asks for two separate ticks, then pays on Stripe's page; the item is added once the confirmation email is sent",
      "The shop appears only in builds made with the shop switched on, and sells nothing until sales open"
    ]
  },
  {
    introducedIn: "2026.12.07",
    createdAt: 1796637685906,
    title: "Charge cards tidy themselves away, and truer odds along a march",
    why: "On a phone the House Charge cards stayed on the map and could not be put away, and a march's percentages on tiles along the way left out your House's bonuses, so they read lower than your real odds.",
    changes: [
      "Once you have opened your House Charges, the cards leave the map by themselves, and a note over your crest says you can find your charges again there",
      "The enemy tiles nearest the start of a march arrow are now scored by the server with your tech, weapons factories and other bonuses, not only the target"
    ]
  },
  {
    introducedIn: "2026.12.07",
    createdAt: 1796641007456,
    title: "Insurgent camps you can see",
    why: "An Insurgent camp looked like any other tile with two soldiers on it.",
    changes: [
      "A camp on open land is a concrete pillbox with a sandbag barricade and a gun post",
      "A captured town or dock keeps its look and flies the Insurgent war banner",
      "Insurgent soldiers wear their own sentry armour on patrol, in battle and on the march"
    ]
  },
  {
    introducedIn: "2026.12.06",
    createdAt: 1796596769199,
    title: "Fortify your AFC",
    why: "Every build was refused on an AFC's nine tiles, so an AFC could never be fortified.",
    changes: [
      "Fortify works on your AFC: a Palisade or Fort on the AFC defends all nine of its tiles",
      "Attack odds and muster costs on any of an AFC's tiles now count a fort on the AFC",
      "Other buildings still can't go on an AFC's tiles"
    ]
  },
  {
    introducedIn: "2026.12.07",
    createdAt: 1796674084148,
    title: "Zoom out of Space View to reach the Sector Map",
    why: "Settings > Sectors seemed to do nothing: My sectors opened behind Settings, and with only one sector the galaxy to fund a new one never showed.",
    changes: [
      "Dukes reach the Sector Map by zooming out of Space View past the strategic map; closing it takes you back",
      "It opens even when only one sector is running, with Fund a new sector in view, so you can pick a grey star",
      "The Sectors button in Settings is gone",
      "The landing and waiting screens offer to fund a new sector only once the public sector is full"
    ]
  },
  {
    introducedIn: "2026.12.07",
    createdAt: 1796676722401,
    title: "Explore bar stays off your menus",
    why: "While planning a scout flight, the Explore bar sat on top of Settings and other menus and covered their buttons.",
    changes: ["The Explore bar steps aside while a menu or panel is open and comes back, plan intact, when you close it"]
  },
  {
    introducedIn: "2026.12.07",
    createdAt: 1796676566376,
    title: "Tidier sign-in in the phone app",
    why: "The app's email and password fields each had a different style, and the account buttons were cramped.",
    changes: [
      "Email, password and display name fields share one style",
      "Password sits under email; display name is marked for new accounts",
      "Log In and Create Account span the width; Forgot password? is a link"
    ]
  },
  {
    introducedIn: "2026.12.07",
    createdAt: 1796674378648,
    title: "The Insurgent banner flies the raised fist, and camp sandbags match",
    why: "The war banner over a captured town showed a planet and cog, a House-style crest, and stood among the towers where it was hard to see.",
    changes: [
      "On the 3D map the banner carries the raised fist, the same mark the Insurgents paint on their land",
      "It stands at the front edge of a captured town, in front of the towers; on a dock it stays in the middle",
      "The sandbag barricade in front of an Insurgent pillbox is the same weathered grey as the pillbox, not orange"
    ]
  },
  {
    introducedIn: "2026.12.07",
    createdAt: 1796679435886,
    title: "No more stuck zoom in the phone app",
    why: "In the phone app, two quick taps on a button could zoom the whole screen in, and it stayed zoomed until you restarted the app.",
    changes: [
      "The app screen no longer zooms on a double-tap or pinch; pinching the map still zooms the map",
      "The browser game is unchanged and can still be zoomed for easier reading"
    ]
  },
  {
    introducedIn: "2026.12.07",
    createdAt: 1796678801825,
    title: "Spot towns, docks and AFCs from next door",
    why: "A town or dock one tile past your sight stayed hidden until you pushed onto it.",
    changes: [
      "Towns, docks and AFCs show while you can see any tile next to them",
      "They return to remembered fog once you can't"
    ]
  },
  { ...MUSTER_ALLIED_GROUND_ENTRY, createdAt: 1796681194167 },
  ...FLAG_ORDERS_CHANGELOG,
  { ...HOSTING_SUBSCRIPTION_ENTRY, createdAt: 1796722533013 }
];
