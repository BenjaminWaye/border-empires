// Owner, 2026-12-31: one price for empty land, and 48 hours in which a new House's first town and AFC can't be taken.
import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const NEW_HOUSE_PEACE_ENTRY: ClientChangelogEntry = {
  createdAt: 1798744637036,
  introducedIn: "2026.12.31",
  title: "Peace for new Houses, and one price for empty land",
  why: "A House that grew in peace could lose everything on its first night, and armies ran out of manpower on empty land before they met an enemy.",
  changes: [
    "Claiming empty land costs 10 manpower a tile wherever it is, by hand or on a march: it no longer costs more the further you are from home",
    "Expansion Doctrine now halves the whole price of claiming land, to 5",
    "Nobody can take a new House's first town or AFC for 48 hours. It ends early if you attack another House, and the game asks before you do",
    "A rival's first letter waits until you have had a look at your own land",
    "An Insurgent camp you have scouted stays on the map after you reload, and the flat map keeps its outpost when it is out of sight",
    "Drone reports name the relics they flew over, first of all their finds",
    "Your charges' search circles stay on the map while you pick a drone's stops",
    "Choosing Grow your town in the guide goes to your town, not to swearing fealty",
    "The guide rings your sealed House charges, not your crest, while a drone report covers them",
    "The game shows the odds before it asks whether to end your protection",
    "Land another House has claimed stays outlined on the map after your drones fly on, and a drone report names the House it found",
    "The Manifest for Siphon says so while you know of nothing to drain",
    "An attack across the sea shows its odds for the land beside the far dock too; the screen stayed on \"Reading the odds…\"",
    "On a phone, Confirm attack and Back stay in view however much the attack screen has to say",
    "On a phone, the Manifest has a button for each branch: Economy, Manpower, War, Aether",
    "An order refused because the land has already changed hands says so: No enemy holds that land now",
    "When the 3D map can't start, the note says so in one line",
    "The Integrity note waits while you are picking a target on the map",
    "Garrisoning a relic says what it gives you: an Ancillary Vault filled your manpower without a word",
    "On a phone, the button that sends a deal stays in view while you scroll",
    "Cross the sea on far land is only offered when it lands you nearer than the land you hold",
    "On a phone, a drone report you have read goes away when you open a tile; it kept coming back over the map",
    "Tips no longer cover what a tile you tapped says about itself",
    "Garrisoning a town you can't feed says that it earns no Coin and stops growing until it is fed",
    "When Insurgents raid you, the Under attack warning takes you to the camp they came from",
    "On a phone, the places you can march to keep their text on the screen",
    "Beating back an attack reads as a win: \"Attack beaten · Camp taken\", not \"Under attack · 1 taken\" in red",
    "The Manifest's card has a close button, so a phone can show the whole tree",
    "An Insurgent camp that attacks you, loses and falls pays its coin like any other camp taken",
    "The Under attack banner also counts the land an attack cut off from its supply",
    "Tapping the badge over your flag opens the flag, not the ground behind it",
    "Hive Mind Modules say what they give: one more flag",
    "The I'm done screen counts the camp bounty from your base's upgrade in the coin you plundered"
  ]
};
