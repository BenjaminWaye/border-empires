import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FLAG_ORDERS_CHANGELOG: ClientChangelogEntry[] = [
  {
    introducedIn: "2026.12.08",
    createdAt: 1796727683482, // Date.now() captured once for this entry.
    title: "One Flag button, and give your flag Orders",
    why: "Tapping your muster flag filled the bar with Advance, Set Hold, March, Expand Capacity, Cancel March and Clear, and attacking a whole region or a far tile was a separate small button.",
    changes: [
      "Your flag's controls are now behind one Flag button: Attack…, Orders, Disband Flag and its Combat reports, with what the flag is doing at the top",
      "Orders: Hold the border, or Clear nearby (what Advance did) with Normal, Extra or Double effort",
      "Grow Flag only shows when the flag is too small for the target it wants",
      "Launch Attack asks This tile or All N connected, on the sheet and the battle screen, so the region attack has no button of its own",
      "A far enemy tile shows one gold Attack that names the flag it marches from; other flags are listed under it",
      "The battle screen now shows where a new flag will be raised, and what each effort costs"
    ]
  },
  {
    introducedIn: "2026.12.08",
    createdAt: 1796729885250, // Date.now() captured once for this entry.
    title: "Flag orders: hold the border, take towns, inflict losses",
    why: "A flag could only sit still or attack whatever was nearest.",
    changes: [
      "Stay keeps a flag still and staged for your next attack, as Hold did",
      "Hold the border: the flag stays put and retakes enemy frontier within 3 steps. It never attacks settled land",
      "Take towns: the flag pushes toward the nearest enemy town you can see, attacking only that town's House",
      "Inflict losses: pick a House, and the flag goes after its muster flags, relay beacons and supply lines first, then its nearest land",
      "Set how much manpower a flag may hold for its orders; the rest of your pool stays free",
      "A flag on these orders grows to fit its target by itself; Grow Flag stays for other flags",
      "When an order has nothing left in reach, the flag holds again and tells you in the Activity feed"
    ]
  }
];
