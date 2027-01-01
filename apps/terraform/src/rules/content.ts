import type { Meter, Perks, Production, Resource } from "./types.js";

// Every number a playtest might want to change lives here.
export const RULES = {
  width: 20,
  height: 12,
  houses: 8,
  afcSpacing: 4,
  /** Coins a House can keep overnight. Coins are the only limit on a day, so nobody can save up for one endless turn. */
  carry: 60,
  startRating: 20,
  startCoins: 60,
  /** A quick contest starts part of the way: on a planet that is already stirring, with more coins to land with. */
  quick: { coins: 40, thawed: 0.6 },
  offerSize: 4,
  /** Projects a House may hold for nothing. Each one saved beyond that costs coins. */
  freeHand: 5,
  keepCoins: 3,
  /** Swaps today's offered projects for new ones, once a day. */
  redrawCoins: 4,
  claimCoins: 4,
  forestPlants: 8,
  forestCoins: 23,
  warmHeat: 8,
  warmCoins: 14,
  pourCoins: 14,
  cityCoins: 25,
  /** Coins each city, and each arcology on top, brings in every day. This is the engine a House builds. */
  cityPays: 3,
  arcologyPays: 3,
  /** Trade with the rest of the system: coins a day for every House once the planet is fully alive. */
  trade: { from: 12, most: 18 },
  cityPoints: 1,
  reach: 2,
  /** Nights an empty claim lasts before it is open ground again. */
  /** Coins a point: at or under the first a project is called good value, over the second poor. */
  worth: { good: 6, poor: 12 },
  claimNights: 4,
  /** An open hex with this many of one House's pieces around it is for that House alone. */
  enclosedBy: 4,
  /** What a gentle neighbour brings round, and on which evenings. */
  gift: { days: [1, 3, 5], coins: 5, plants: 3 },
  /** Unbuilt hexes needed for each coin of ground rent a day. */
  hexesPerRent: 2,
  moduleSockets: 6,
  coastCoins: 2,
  hexesPerPour: 2,
  temperatureGoal: 24,
  oxygenGoal: 29,
  /** Water one basin can take in a night, so a hex that is 3 pours from flooding is safe tonight. */
  poursPerNight: 2,
  /** A standing order against one rival; each use makes the next cost more. */
  sabotage: { coins: 8, rise: 6, takes: 12, /** Points it costs on the last day, when coins no longer matter. */ points: 3 },
  /** Undoes the growth of one rival wild forest or arcology. Its price rises together with sabotage. */
  raid: { coins: 12 },
  /** Takes down one of your own buildings. */
  clear: { coins: 4 },
  /** Rivals gang up on a House this far ahead of the next one. */
  runaway: 7,
  /** From this day one great work a night goes to the biggest sealed bid. Only one House can ever hold each. */
  greatFrom: { quick: 4, short: 5, full: 5 },
  /** How many Houses may choose the same breakthrough. */
  breakthroughPlaces: 3,
  /** What a legacy is still worth when a rival with more of it left the same one. */
  sharedLegacy: 2 / 3,
  /** What the biggest bid wins on the last night. */
  fairPoints: 10,
  fairSecond: 4,
  /** For reaching a milestone after someone else did. */
  followerPoints: 2,
  /** Mornings on which every House may choose a breakthrough. */
  /** What any breakthrough scores at once. */
  breakthroughAtOnce: 3,
  breakthroughDays: { quick: [2, 4], short: [3, 5], full: [4, 7] },
  /** The most one legacy can score. */
  legacyMost: { quick: 12, short: 16, full: 22 },
  /** From this day a House may pledge itself to a legacy in the open. It can't be changed. It is never halved, and pays this much more if nobody with more leaves the same one. */
  pledgeFrom: { quick: 5, short: 6, full: 6 },
  pledgeBonus: 5,
  /** From this day the planet takes a step by itself where nobody ordered one. */
  driftFrom: 3,
  /** For this many days a House remembers a strike by the player, and pays it back when it can. */
  /** The winning bid, as shares of what the richest rival holds that morning. */
  /** The runner-up for a great work gets its coins back, and this. */
  greatSecond: 3,
  fairGuess: [0.31, 0.38],
  greatGuess: [0.31, 0.43],
  /** Before this day shared ground goes to whoever builds first; from then on it goes to the highest sealed bid. */
  auctionsFrom: 4,
  /** Among gentle rivals, nobody else settles this close to the player's lander until this day. */
  elbowRoom: { hexes: 2, until: 5 },
  /** What a player is advised to bid before any auction has shown the going rate. */
  firstBid: 3,
  /** No schemes in the first days. */
  schemesFrom: { fair: 3, ruthless: 1 },
  /** A strike takes at least what its card says, or this share of a day's coins if that is more, so it still hurts late on. */
  strikeShare: 0.3,
  /** Rivals leave each other alone until this day, except for a ruthless neighbour. */
  brawlsFrom: 4,
  /** The planet is habitable before every last basin is full. */
  sparePours: 9,
  /** A short contest needs less of everything. */
  shortGoals: { temperature: 15, oxygen: 15, oceans: 7 },
  /** Each kind of place a House's map turns into scores this, once. */
  placePoints: 2,
  /** What closing the ring around a named place adds: every neighbour built on by its House, or sea. */
  greatPlace: 3,
  /** Gentle rivals waste nothing on each other, so without this they would score more than fair ones. */
  gentle: { daily: -11 },
  /** Fair rivals play every coin well, so they earn a little less and a good player can still catch them. A long contest gives that player more time to pull away, so there they earn a little more. */
  fair: { daily: -8, long: -6 },
  /** Points for the first House each day to land a strike on whoever leads that morning. */
  bounty: 2,
  /** The last day's gamble for a House this far behind: points taken from the leader, or lost if the leader is on watch. */
  lastWatch: 0.4,
  stand: { behind: 10, points: 6, risk: 4, coins: 20 },
  /** Days between one plot against the player and the next (every day against a leader among ruthless rivals), and how many Houses may be ahead of a player worth plotting against. */
  plotEvery: 2,
  plotAgainstBest: 4,
  /** Among ruthless rivals, two plot at once against a player in the lead, from this many days after the first strikes. */
  packAfter: 2,
  /** Ruthless rivals earn as much as the player. What makes them hard is how they fight. */
  ruthless: { daily: 0 },
  /** Share of the temperature goal at which each half of the polar ice melts. */
  meltAt: [0.35, 0.7],
  growForest: { coins: 12, rise: 1, points: 2, oxygen: 0.4 },
  /** A second storey: the building pays twice as much. Like wild forests and arcologies, every one makes the House's next dearer. */
  growBuilding: { coins: 16, rise: 4, points: 2 },
  growCity: { coins: 22, rise: 4, points: 4, temperature: 0.5, forests: 2 },
  wall: { coins: 8 },
  buyout: { coins: 10 },
  /** Taking a rival's young forest or a building that sits against this many of your own. Half the price goes to them. */
  takeover: { coins: 24, beside: 2, from: 4 },
  chargeCoins: 6,
  reefPlants: 4,
  /** A reef planted on open sea: 1 point, 1 more beside your city, 1 more beside another of your reefs. */
  reef: { plants: 5, coins: 14, rise: { plants: 1, coins: 3 } },
  /** The most steps each meter can take in one night. Orders past that still score. */
  stepsPerNight: { quick: { temperature: 4, oxygen: 4, oceans: 3 }, short: { temperature: 3, oxygen: 3, oceans: 2 }, full: { temperature: 5, oxygen: 6, oceans: 4 } },
  /** The air needs time to settle: no last day comes before this one. */
  earliestEnd: { quick: 5, short: 7, full: 8 },
  /** Forests and reefs that together seed 1 plant a day. */
  seedersPerPlant: 4,
  /** Coins for Houses well behind the leader: a share of the gap, every morning. */
  relief: { from: 3, gap: 3, share: 1, most: 32 },
  /** Gentle rivals never strike, so a runaway player is kept company by quicker relief instead. */
  /** The points after which a gentle rival calls it a day. */
  gentleLeap: 13,
  gentleRelief: { share: 1.7, most: 42 },
  /** A House hit by a scheme can't be hit again before this many days pass. */
  alertDays: 2,
  /** What it costs extra to strike at the leader while it is on its guard. Nobody else can be struck then. */
  alertCoins: 10,
  /** From this day a lander can send a city beyond its reach, for more coins, so nobody is ever walled in for good. */
  colony: { from: 3, coins: 16 },
  /** A strike at a House this far ahead of you costs less. */
  chase: { behind: 20, coins: 6 },
  /** How many nights a watch stays up if nobody strikes. */
  watchNights: 1,
  /** A night watch over your land or over your lander: strikes there fail. Costs more each time. */
  guard: { coins: 6, rise: 4 },
  /** What a plotting House asks to stay home for a night. It gets the coins, and one it was struck by first won't get this offer. */
  truceCoins: 14,
  /** What it takes to send a plotter after someone else. */
  hireCoins: 24,
  /** How far a forecast of a rival's last day may be out, either way. */
  foreseeWithin: 7,
  /** How far behind a pledged legacy a ruthless rival may be and still race for it. */
  contestWithin: 6,
  /** How many of each wonder one planet has room for. */
  wondersEach: 2,
  /** However many discounts a House has, a building or lander upgrade costs at least this. */
  leastCoins: 4,
  /** Late on, plants with nowhere to go can be sent to the next world for a point. */
  sendPlants: 8,
  /** From the second breakthrough on, landers and cities reach this much further, so the last days open new ground. */
  lateReach: 1,
  /** Named places draw settlers: a House builds this much further around each one it has made. */
  placeReach: 1,
  /** The first night a milestone can be won: earlier ones went to whoever happened to land well. */
  milestonesFrom: 3,
  sellSpare: { amount: 5, coins: 6 },
  lastDay: { quick: 6, short: 20, full: 20 },
  milestonePoints: 5,
  /** What each House takes when several reach a milestone on the same night. */
  milestoneTie: 3
} as const;

export type Trait = { readonly id: string; readonly house: string; readonly title: string; /** The House in a few words. */ readonly brief: string; readonly text: string; readonly color: string; readonly perks: Perks; readonly start: Partial<Record<Resource, number>>; readonly production: Partial<Production> };

export const TRAITS: readonly Trait[] = [
  { id: "verdant", house: "House Sylvane", title: "Seed keepers", brief: "Forests grow easily.", text: "Every 3 forests seed a plant a day, not every 4. Forests cost 2 fewer plants. 3 more coins a day.", color: "#8bd450", perks: { forestPlants: -2, seeders: -1 }, start: { plants: 4 }, production: { plants: 1, coins: 3 } },
  { id: "tidal", house: "House Merrow", title: "Tide makers", brief: "Cheap water and reefs.", text: "Reefs cost about half. Pouring water costs 5 fewer coins. 12 more coins a day.", color: "#4cb7ff", perks: { pourCoins: -5, reefPlants: -2, reefCoins: -6 }, start: {}, production: { coins: 12 } },
  { id: "forge", house: "House Cindral", title: "Core tappers", brief: "Warms the planet cheaply.", text: "Raising warmth costs 2 less heat, or 4 fewer coins. Start with 8 heat, and 5 more a day.", color: "#ff7a45", perks: { warmHeat: -2, warmCoins: -4 }, start: { heat: 8 }, production: { heat: 5, coins: 1 } },
  { id: "builders", house: "House Aurelin", title: "City founders", brief: "Cheap cities, easy towers.", text: "Arcologies need no forests beside them. Cities cost 6 fewer coins. 3 more coins a day.", color: "#ffd166", perks: { cityCoins: -6, arcologyForests: -2 }, start: {}, production: { coins: 3 } },
  { id: "engineers", house: "House Tessaly", title: "Engineers", brief: "More projects, for less.", text: "Five projects offered every day, not four. Projects cost 2 fewer coins.", color: "#c792ff", perks: { projectCoins: -2, offer: 1 }, start: {}, production: {} },
  { id: "drovers", house: "House Orrick", title: "Work crews", brief: "Cheap buildings.", text: "Buildings and lander upgrades cost 4 fewer coins. 7 more coins a day.", color: "#ff5d8f", perks: { buildCoins: -4 }, start: {}, production: { coins: 7 } },
  { id: "coastal", house: "House Pelagor", title: "Harbour folk", brief: "Paid to build by the sea.", text: "Building beside the ocean pays 2 more coins per ocean hex. 9 more coins a day.", color: "#3ce0c4", perks: { coastCoins: 2 }, start: { coins: 6 }, production: { coins: 9 } },
  { id: "rangers", house: "House Dunmar", title: "Rangers", brief: "Cheap land, kept for good.", text: "Claims never run out, and cost 2 fewer coins. 1 more coin a day.", color: "#a9b4c6", perks: { claimCoins: -2, lasting: 1 }, start: { coins: 4 }, production: { coins: 1 } }
];

export const traitOf = (id: string): Trait => {
  const trait = TRAITS.find((entry) => entry.id === id);
  if (!trait) throw new Error(`Unknown trait ${id}`);
  return trait;
};

export type Look = "reactor" | "solar" | "greenhouse" | "mine" | "lab" | "market" | "tower" | "worldtree" | "arch" | "seacrown";
export type Project = {
  readonly id: string;
  readonly name: string;
  readonly kind: "event" | "building" | "life" | "module";
  readonly coins: number;
  readonly text: string;
  /** Meter shares (0..1) the planet must have reached, or must not have passed yet. */
  readonly needs?: Partial<Record<Meter, number>>;
  readonly before?: Partial<Record<Meter, number>>;
  readonly gain?: Partial<Record<Resource, number>>;
  readonly production?: Partial<Production>;
  readonly rating?: number;
  readonly warm?: number;
  readonly pours?: number;
  readonly green?: number;
  readonly points?: number;
  /** Points for what the House has built, counted when the project is played. */
  readonly per?: { readonly count: "coast" | "cities" | "buildings" | "wood" | "wild" | "claims"; readonly each: number; readonly every: number; readonly most: number };
  /** Plants it costs on top of coins. */
  readonly plants?: number;
  readonly perks?: Perks;
  /** What the leading House, or the runner-up if you lead, loses tomorrow. */
  readonly guard?: boolean;
  readonly strike?: { readonly coins: number };
  readonly look?: Look;
  /** The Border Empires AFC machine drawn in the socket. */
  readonly model?: string;
};

export const PROJECTS: readonly Project[] = [
  { id: "ice-comet", name: "Ice comet", kind: "event", coins: 26, pours: 2, text: "Pour water twice into one basin." },
  { id: "ember-shower", name: "Ember shower", kind: "event", coins: 21, warm: 2, text: "Raise warmth 2 steps." },
  { id: "aquifer", name: "Tapped aquifer", kind: "event", coins: 13, pours: 1, text: "Pour water into one basin." },
  { id: "seed-barrage", name: "Seed barrage", kind: "event", coins: 9, gain: { plants: 8 }, text: "Gain 8 plants." },
  { id: "supply-drop", name: "Supply drop", kind: "event", coins: 3, gain: { coins: 8, heat: 2 }, text: "Gain 8 coins and 2 heat." },
  { id: "algal-tide", name: "Algal tide", kind: "event", coins: 12, needs: { oceans: 0.35 }, green: 1, gain: { plants: 4 }, text: "Raise oxygen 1 step and gain 4 plants." },
  { id: "survey-prize", name: "Survey prize", kind: "event", coins: 13, points: 2, text: "Worth 2 points." },
  { id: "sky-mirror", name: "Sky mirror", kind: "event", coins: 12, warm: 1, gain: { heat: 3 }, text: "Raise warmth 1 step and gain 3 heat." },

  { id: "embargo", name: "Trade embargo", kind: "event", coins: 6, strike: { coins: 14 }, gain: { coins: 2 }, text: "A rival loses 14 coins or more tomorrow. Gain 2 coins." },
  { id: "crew-poaching", name: "Crew poaching", kind: "event", coins: 14, strike: { coins: 16 }, gain: { coins: 5 }, text: "A rival loses 16 coins or more tomorrow. Gain 5." },

  { id: "night-watch", name: "Night watch", kind: "event", coins: 20, guard: true, text: "Strikes and takeovers against you fail. Lasts tonight only." },

  { id: "geothermal-plant", name: "Geothermal plant", kind: "building", look: "reactor", coins: 11, production: { heat: 3 }, text: "3 heat a day." },
  { id: "deep-bore", name: "Deep bore", kind: "building", look: "reactor", coins: 19, production: { heat: 5 }, text: "5 heat a day." },
  { id: "sun-field", name: "Sun field", kind: "building", look: "solar", coins: 10, production: { coins: 3 }, text: "3 coins a day." },
  { id: "ore-works", name: "Ore works", kind: "building", look: "mine", coins: 17, production: { coins: 5 }, text: "5 coins a day." },
  { id: "glasshouse", name: "Glasshouse", kind: "building", look: "greenhouse", coins: 11, production: { plants: 2 }, text: "2 plants a day." },
  { id: "trade-hall", name: "Trade hall", kind: "building", look: "market", coins: 14, production: { coins: 2 }, points: 1, text: "2 coins a day. Worth 1 point." },
  { id: "field-lab", name: "Field laboratory", kind: "building", look: "lab", coins: 15, production: { coins: 1 }, points: 2, text: "1 coin a day. Worth 2 points." },
  { id: "greenhouse-stacks", name: "Vapour stacks", kind: "building", look: "reactor", coins: 15, before: { temperature: 0.6 }, warm: 1, production: { heat: 2 }, text: "Raise warmth 1 step. 2 heat a day." },
  { id: "biodome", name: "Biodome", kind: "building", look: "greenhouse", coins: 18, green: 1, production: { plants: 2 }, text: "Raise oxygen 1 step. 2 plants a day." },
  { id: "harbour", name: "Shipping guild", kind: "building", look: "market", coins: 17, needs: { oceans: 0.4 }, production: { coins: 4 }, points: 1, text: "4 coins a day. Worth 1 point." },

  { id: "lichen", name: "Lichen fields", kind: "life", coins: 8, needs: { temperature: 0.2 }, production: { plants: 2 }, text: "2 plants a day." },
  { id: "tundra-moss", name: "Tundra moss", kind: "life", coins: 7, before: { temperature: 0.5 }, production: { plants: 1 }, gain: { plants: 3 }, text: "1 plant a day and 3 plants now." },
  { id: "grassland", name: "Grassland", kind: "life", coins: 12, needs: { temperature: 0.4 }, production: { plants: 3 }, text: "3 plants a day." },
  { id: "plankton", name: "Plankton blooms", kind: "life", coins: 10, needs: { oceans: 0.3 }, green: 1, production: { plants: 1 }, text: "Raise oxygen 1 step. 1 plant a day." },
  { id: "pollinators", name: "Pollinators", kind: "life", coins: 11, needs: { oxygen: 0.35 }, production: { plants: 1, coins: 1 }, points: 1, text: "1 plant and 1 coin a day. Worth 1 point." },
  { id: "herds", name: "Grazing herds", kind: "life", coins: 18, needs: { oxygen: 0.5 }, production: { coins: 2 }, points: 2, text: "2 coins a day. Worth 2 points." },
  { id: "great-fish", name: "Great fish", kind: "life", coins: 20, needs: { oceans: 0.6 }, points: 3, text: "Worth 3 points." },
  { id: "songbirds", name: "Songbirds", kind: "life", coins: 24, needs: { oxygen: 0.65 }, points: 4, text: "Worth 4 points." },

  // Worth waiting for: poor company on the first day, and the best cards there are once the planet has caught up.
  { id: "first-rain", name: "First rain", kind: "event", coins: 12, needs: { oceans: 0.55 }, gain: { plants: 8 }, points: 3, text: "Gain 8 plants. Worth 3 points." },
  { id: "warm-currents", name: "Warm currents", kind: "life", coins: 15, needs: { temperature: 0.65 }, production: { plants: 2 }, points: 4, text: "2 plants a day. Worth 4 points." },
  { id: "orchards", name: "Orchards", kind: "life", coins: 14, needs: { temperature: 0.5 }, production: { coins: 4 }, points: 2, text: "4 coins a day. Worth 2 points." },
  { id: "river-trade", name: "River trade", kind: "building", look: "market", coins: 18, needs: { oceans: 0.7 }, production: { coins: 5 }, points: 4, text: "5 coins a day. Worth 4 points." },
  { id: "open-air", name: "Open-air day", kind: "event", coins: 18, needs: { oxygen: 0.7 }, points: 5, text: "Everyone takes their helmets off. Worth 5 points." },
  { id: "great-migration", name: "Great migration", kind: "life", coins: 24, needs: { oxygen: 0.8 }, points: 7, text: "Worth 7 points." },

  { id: "sky-elevator", name: "Sky elevator", kind: "building", look: "tower", coins: 44, production: { coins: 3 }, points: 5, text: "3 coins a day. Worth 5 points." },
  { id: "magnetic-shield", name: "Magnetic shield", kind: "event", coins: 42, warm: 1, green: 1, points: 3, text: "Raise warmth and oxygen 1 step. Worth 3 points." },
  { id: "world-archive", name: "World archive", kind: "building", look: "lab", coins: 38, needs: { oxygen: 0.3 }, points: 5, text: "Worth 5 points." },
  { id: "cloud-weavers", name: "Cloud weavers", kind: "event", coins: 36, needs: { temperature: 0.4 }, pours: 2, points: 1, text: "Pour water twice into one basin. Worth 1 point." },
  { id: "old-growth", name: "Old growth", kind: "life", coins: 30, needs: { oxygen: 0.5 }, points: 4, text: "Worth 4 points." },

  { id: "shore-parks", name: "Shore parks", kind: "event", coins: 28, needs: { oceans: 0.35 }, per: { count: "coast", each: 1, every: 2, most: 6 }, text: "1 point for every 2 hexes you own beside the sea, up to 6." },
  { id: "guild-charter", name: "Guild charter", kind: "event", coins: 27, per: { count: "buildings", each: 1, every: 1, most: 6 }, text: "1 point for each building you own, up to 6." },
  { id: "city-league", name: "League of cities", kind: "event", coins: 36, per: { count: "cities", each: 2, every: 1, most: 8 }, text: "2 points for each city you own, up to 8." },
  { id: "long-walk", name: "The long walk", kind: "event", coins: 33, needs: { oxygen: 0.4 }, per: { count: "wood", each: 1, every: 1, most: 7 }, text: "1 point for each forest in your largest connected wood, up to 7." },
  { id: "wild-census", name: "Wildlife census", kind: "event", coins: 32, needs: { oxygen: 0.5 }, per: { count: "wild", each: 2, every: 1, most: 8 }, text: "2 points for each forest you let grow wild, up to 8." },
  { id: "open-range", name: "Open range", kind: "event", coins: 20, needs: { oxygen: 0.4 }, per: { count: "claims", each: 1, every: 2, most: 5 }, text: "1 point for every 2 empty hexes you own, up to 5." },
  { id: "landing-day", name: "Landing day festival", kind: "event", coins: 16, gain: { plants: 3 }, points: 2, text: "Gain 3 plants. Worth 2 points." },
  { id: "seed-ark", name: "Seed ark", kind: "event", coins: 10, plants: 12, points: 3, text: "Seeds for the next world. Worth 3 points." },

  { id: "seed-foundry", name: "Seed foundry", kind: "module", model: "terrain-engineering", coins: 12, perks: { forestPlants: -2, forestCoins: -4 }, text: "Forests cost 2 fewer plants, or 4 fewer coins." },
  { id: "pump-array", name: "Pump array", kind: "module", model: "navigation", coins: 11, perks: { pourCoins: -4 }, text: "Pouring water costs 4 fewer coins." },
  { id: "heat-exchanger", name: "Heat exchanger", kind: "module", model: "masonry", coins: 11, perks: { warmHeat: -2, warmCoins: -3 }, text: "Warming costs 2 less heat, or 3 fewer coins." },
  { id: "drone-bay", name: "Drone bay", kind: "module", model: "aeronautics", coins: 14, production: { coins: 4 }, text: "4 coins a day." },
  { id: "habitat-press", name: "Habitat press", kind: "module", model: "trade", coins: 12, perks: { cityCoins: -6 }, text: "Cities cost 6 fewer coins." },
  { id: "survey-mast", name: "Survey mast", kind: "module", model: "radar", coins: 8, perks: { reach: 1 }, text: "Your lander reaches 1 hex further." },
  { id: "patent-core", name: "Patent core", kind: "module", model: "crystal-lattices", coins: 10, perks: { projectCoins: -2 }, text: "Projects cost 2 fewer coins." },
  { id: "nursery", name: "Drone nursery", kind: "module", model: "terrain-engineering", coins: 12, perks: { forestPays: 4 }, text: "Every forest you plant pays 4 coins." },
  { id: "rain-seeder", name: "Rain seeder", kind: "module", model: "navigation", coins: 10, perks: { pourPlants: 3 }, text: "Every pour you order gives 3 plants." },
  { id: "field-station", name: "Field station", kind: "module", model: "radar", coins: 10, perks: { lifePays: 6 }, text: "Every life project you play pays 6 coins." },
  { id: "garden-charter", name: "Garden charter", kind: "module", model: "trade", coins: 9, perks: { cityPlants: 5 }, text: "Every city you found gives 5 plants." },
  { id: "tide-works", name: "Tide works", kind: "module", model: "harborcraft", coins: 8, perks: { coastCoins: 1 }, production: { coins: 1 }, text: "Building by the ocean pays 1 more per ocean hex. 1 coin a day." }
];

/** One of a kind. Never drawn as cards: each is won by sealed bid on one night, and works for its House from then on. */
export const GREATS: readonly Project[] = [
  { id: "dawn-mirror", name: "Dawn mirror", kind: "module", model: "crystal-lattices", coins: 0, points: 8, perks: { forestPays: 6 }, text: "8 points, and every forest you plant pays 6 coins." },
  { id: "star-harbour", name: "Star harbour", kind: "module", model: "harborcraft", coins: 0, points: 8, production: { coins: 9 }, text: "8 points and 9 coins a day." },
  { id: "world-loom", name: "World loom", kind: "module", model: "masonry", coins: 0, points: 8, perks: { buildCoins: -7 }, text: "8 points, and new buildings and lander upgrades cost 7 fewer coins." },
  { id: "far-lens", name: "Far lens", kind: "module", model: "radar", coins: 0, points: 9, perks: { reach: 2 }, text: "9 points, and your lander reaches 2 hexes further." },
  { id: "seed-moon", name: "Seed moon", kind: "module", model: "terrain-engineering", coins: 0, points: 8, production: { plants: 5 }, text: "8 points and 5 plants a day." },
  { id: "glass-capital", name: "Glass capital", kind: "module", model: "trade", coins: 0, points: 9, perks: { cityCoins: -10 }, text: "9 points, and your cities cost 10 fewer coins." },
  { id: "song-tower", name: "Song tower", kind: "module", model: "aeronautics", coins: 0, points: 10, perks: { lifePays: 8 }, text: "10 points, and every life project you play pays 8 coins." }
];
export const isGreat = (id: string): boolean => GREATS.some((great) => great.id === id);

/** One each, in the later days, on a site of the House's choosing. What touches it is what it scores. */
export const WONDERS: readonly Project[] = [
  { id: "world-tree", name: "World tree", kind: "building", look: "worldtree", coins: 32, text: "2 points for each forest of yours touching it." },
  { id: "meeting-arch", name: "Meeting arch", kind: "building", look: "arch", coins: 32, text: "2 points for each of these touching it: a forest, a city, a building, the sea. 2 more for all four." },
  { id: "sea-crown", name: "Sea crown", kind: "building", look: "seacrown", coins: 32, text: "2 points for each sea hex touching it." }
];
export const isWonder = (id: string): boolean => WONDERS.some((wonder) => wonder.id === id);

/** Never drawn as a card: any House can order it, for a price that rises. */
export const SABOTAGE: Project = { id: "sabotage", name: "Sabotage", kind: "event", coins: RULES.sabotage.coins, strike: { coins: RULES.sabotage.takes }, text: "A rival of your choice loses coins tomorrow." };

const PROJECTS_BY_ID = new Map([...PROJECTS, ...GREATS, ...WONDERS, SABOTAGE].map((project) => [project.id, project]));
export const projectOf = (id: string): Project => {
  const project = PROJECTS_BY_ID.get(id);
  if (!project) throw new Error(`Unknown project ${id}`);
  return project;
};

export const BASIN_NAMES = ["Mirror Deep", "Sorrow Basin", "The Bowl", "Long Hollow", "Quiet Reach", "Cradle"];

export type Length = "quick" | "short" | "full";
/** How long a contest is, for every number that depends on it. */
export const lengthOf = ({ kind }: { readonly kind: { readonly short: boolean; readonly quick?: boolean } }): Length => (kind.quick ? "quick" : kind.short ? "short" : "full");
