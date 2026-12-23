// Waystation cosmetics (owner decisions 2026-12-21, docs/cosmetics.md
// "Found in waystations"). Cheap looks of the aether age, one or two in
// every slot. Each is sold in the shop for USD 0.99 and can also turn up
// as a bonus when a player opens a waystation: the bonus never replaces the
// waystation's own reward, and money never buys power.
//
// The crests among them live in crest-cosmetics.ts (marked
// `waystationDrop: true`); the standards and ancillary skins live here.

/** Chance that opening a waystation also drops a cosmetic the account lacks. */
export const WAYSTATION_COSMETIC_DROP_CHANCE = 0.05;

/** At most this many waystation drops per account per Sector Contest. */
export const WAYSTATION_COSMETIC_DROPS_PER_CONTEST = 2;

/** One-time shop price of each waystation cosmetic, in US cents. */
export const WAYSTATION_COSMETIC_PRICE_USD_CENTS = 99;

export const WAYSTATION_LOOK_COSMETICS = [
  {
    id: "flag-aether-circuit",
    slot: "musterFlag",
    waystationDrop: true,
    label: "Aether circuit standard",
    description: "A muster standard traced with glowing aether circuitry along its hem."
  },
  {
    id: "flag-warp-chevron",
    slot: "musterFlag",
    waystationDrop: true,
    label: "Warp chevron standard",
    description: "A muster standard split by a bright chrome chevron, like a prow at warp."
  },
  {
    id: "ancillaries-void-plate",
    slot: "ancillaries",
    waystationDrop: true,
    label: "Void plate",
    description: "House ancillaries as Void Legion troopers: matte black plate, aether-cyan visor and lights, energy rifles."
  },
  {
    id: "ancillaries-chrome",
    slot: "ancillaries",
    waystationDrop: true,
    label: "Chrome vanguard",
    description: "House ancillaries in polished chrome plate."
  }
] as const;

type LookId = (typeof WAYSTATION_LOOK_COSMETICS)[number]["id"];

const lookProduct = <Id extends LookId>(id: Id, name: string) =>
  ({ id, name, priceUsdCents: WAYSTATION_COSMETIC_PRICE_USD_CENTS, grants: [id] as const }) as const;

/** The standards and ancillary skins as shop products; the crests sell through PAID_CREST_PRODUCTS. */
export const WAYSTATION_LOOK_PRODUCTS = [
  lookProduct("flag-aether-circuit", "Aether circuit standard"),
  lookProduct("flag-warp-chevron", "Warp chevron standard"),
  lookProduct("ancillaries-void-plate", "Void plate ancillaries"),
  lookProduct("ancillaries-chrome", "Chrome vanguard ancillaries")
] as const;
