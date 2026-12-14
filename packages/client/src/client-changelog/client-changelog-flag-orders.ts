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
  },
  {
    introducedIn: "2026.12.08",
    createdAt: 1796769117963, // Date.now() captured once for this entry.
    title: "Flag orders: see their targets, dig for towns, set them from Launch Attack",
    why: "You couldn't see what a flag's orders would go after, towns are rarely in sight from the border, and a flag raised by Launch Attack always just waited.",
    changes: [
      "Orders is now a low panel with the map left in view: as you pick an order, the map marks its targets in red with a dotted path from the flag, and the panel says what is marked. Set orders sends it",
      "Select your flag to see what its orders are going after, marked the same way",
      "Take towns with no town in sight digs into one enemy House's land to find one, and keeps to that House once it has taken some of its land",
      "Inflict losses digs into its House's land to find its flags and beacons, and crosses open land to reach that House",
      "When the Launch Attack sheet raises a new flag, it also asks what the flag does next: Stay, Hold border, Clear nearby, Take towns or Inflict losses on that House",
      "A flag raised by a quick Launch Attack (one that fires without its sheet) offers Give orders once its attack has gone out"
    ]
  },
  {
    createdAt: 1797195993786, // Date.now() captured once for this entry.
    introducedIn: "2026.12.13",
    title: "Take towns goes after towns you remember",
    why: "A flag on Take towns next to an Insurgent town a few tiles away said no enemy town was in sight and never moved: your land only sees one tile past its edge, so the town sat in the fog.",
    changes: [
      "Take towns now goes after enemy towns you remember in the fog, and crosses the fog to reach them. Towns you have never seen, or that changed hands since you looked, don't count",
      "Insurgent towns count for Take towns even when no Insurgent land touches yours, as long as the flag can reach them. One across water no longer stops it digging into a House it can reach"
    ]
  }
];
