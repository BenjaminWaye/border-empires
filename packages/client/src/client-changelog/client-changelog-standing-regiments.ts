import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const STANDING_REGIMENTS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797974830825,
  introducedIn: "2026.12.22",
  title: "Standing regiments (staging test)",
  why: "There was no way to get ready for a war ahead of time: a flag only holds manpower in one place, and it lapses after two days.",
  changes: [
    "Train regiments in Build ▸ Military on a Town or larger: 100 manpower each, ready in 1 minute",
    "Order several at once: they queue and train one after another",
    "A Town holds 1, a City 2, a Great City 3, a Monumental City 4",
    "Your AFCs train them too and hold 6",
    "A trained regiment waits in its town and never lapses",
    "Send it to any of your muster flags: it marches as fast as a flag does, 2 seconds a tile, and its 100 joins the flag",
    "Your muster flags no longer fill from your manpower pool: only regiments fill them, so train and send regiments before you attack",
    "From a flag: Call Regiment brings the nearest waiting one, Call All brings them all, and Train Regiment queues one at the nearest town or AFC with room",
    "The flag stays open after Train Regiment or Call, so you can press them again, and Call Regiment shows when your next regiment is ready",
    "A flag has no cap while regiments are on: it holds whatever regiments bring it, and Grow Flag is gone",
    "The flag and the Flags list say when regiments are on the way: \"1 regiment on the way, arrives in 6s\"",
    "Attacks on garrisoned land near a town or AFC are now battles: the town's militia and the regiments waiting nearby fight it out over several rounds",
    "In a battle you lose only your casualties: the rest stay on the flag. Defending regiments lose strength, and a broken one is gone",
    "Both sides get a report of each battle",
    "A flag attacks in whole regiments: 1 at open land, and at land a town or AFC guards, 2, 3 or 4 for every defender (Normal, Extra, Double effort), the town's militia counting as one",
    "A flag that waits says why: \"Needs 6–8 regiments for (368, 161), defended. 3 here\". You see only roughly how strong the defence is",
    "A flag waiting for regiments shows in the Flags list",
    "Your own Attack sends whole regiments too: the Attack sheet offers 2:1, 3:1 and 4:1 on garrisoned land, and says how many regiments you need when your flag holds too few",
    "Frontier tiles still cost their usual manpower, not a whole regiment",
    "Each regiment shows its strength and what it lost in battle: \"64 of 100 · lost 36\". Damaged regiments don't heal yet",
    "Train Regiment on a flag counts down on the button while regiments train: \"Ready in 45s\"",
    "A flag with no regiments says so: a warning on the flag and in the Flags list, a red map alert, and a toast when it runs out",
    "Regiments stay regiments on a flag: the flag and the Flags list show each one's health, \"3 regiments here: 100 · 64 (lost 36) · 100\"",
    "An attack's losses come off the regiments it sent, and Disband walks the flag's regiments home at the strength they have left",
    "Send Weakest Home on a flag sends its most damaged regiment back to its town; the flag keeps the rest",
    "A flag that goes stale or is cleared also walks its regiments home instead of dropping them into your pool",
    "Old flags now clear even when every flag you have is old; before, they stayed up for good",
    "Lose the town or AFC and the regiments waiting in it are lost too",
    "On the staging server only, to try it out"
  ]
};
