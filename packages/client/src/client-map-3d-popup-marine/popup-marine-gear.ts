// The cosmetic war industry behind one side's battle squad: which weapons
// factories its empire owns (the server's CombatBroadcastPayload
// attackerGear/defenderGear, remembered per owner by client-battle-overlay.ts
// so a pre-resolution skirmish already shows it). Each factory adds its own
// touch to the same squad -- Titanium: every soldier wears the heavy armour
// model (marineModelFor, popup-marine-asset.ts); Umbrite: Umbrite rounds
// instead of standard bolts (popup-marine-shot-render.ts) -- so any
// combination just composes. Purely cosmetic: the combat bonuses themselves
// are applied server-side regardless of what renders.
//
// Adding a weapons factory: add its kind here with its wire flag (the
// matching BattleWarGear field the simulation sets in battleWarGearFor) and
// its structure type, then give it a look where the squad is drawn.
import type { AncillariesCosmeticId } from "@border-empires/shared";

/** Every weapons factory type with a battle look. */
export const WEAPONS_FACTORY_KINDS = ["titanium", "umbrite"] as const;
export type WeaponsFactoryKind = (typeof WEAPONS_FACTORY_KINDS)[number];

/** The BattleWarGear flag (sim-protocol) that says a side owns each factory. */
export const WIRE_FLAG_BY_FACTORY = {
  titanium: "titaniumArmor",
  umbrite: "umbriteArms"
} as const satisfies Record<WeaponsFactoryKind, string>;
export type WireWarGear = Partial<Record<(typeof WIRE_FLAG_BY_FACTORY)[WeaponsFactoryKind], boolean>>;

/** The structure whose ownership grants each factory's gear -- the same
 * existence check the simulation's battleWarGearFor makes. */
export const STRUCTURE_BY_FACTORY = {
  titanium: "TITANIUM_WEAPONS_FACTORY",
  umbrite: "UMBRITE_WEAPONS_FACTORY"
} as const satisfies Record<WeaponsFactoryKind, string>;

/** A squad's factories, plus the ancillaries cosmetic its House shows
 * (`skin`, added on the client by withSquadSkin in client-cosmetics.ts --
 * never sent by the server, never read by combat), and whether it is a
 * Planetary Defense squad (`planetaryDefense`, set on the client by
 * squadGearForOwner in client-planetary-defense-style.ts -- those soldiers
 * always wear their own sentry model). */
export type SquadGear = Partial<Record<WeaponsFactoryKind, boolean>> & { skin?: AncillariesCosmeticId; planetaryDefense?: boolean };

/** The soldier models a squad can wear: the standard marine, the heavy
 * armour of an empire running a Titanium Weapons Factory, the paid Lancet
 * guard look, that guard in titanium plate, the Planetary Defense sentry,
 * and the two waystation looks (Void plate, Chrome vanguard), each on the
 * standard marine and on the heavy armour. The waystation looks bake no
 * model of their own: they are the standard or heavy bake in another
 * material (marineModelBake, marineModelLook; popup-marine-look.ts). */
export const MARINE_MODEL_KEYS = [
  "standard", "heavy", "lancet", "lancetTitan", "planetaryDefense", "voidPlate", "voidPlateTitan", "chrome", "chromeTitan"
] as const;
export type MarineModelKey = (typeof MARINE_MODEL_KEYS)[number];

/** The baked models; every other model key wears one of these. */
export type MarineBakeKey = Exclude<MarineModelKey, "voidPlate" | "voidPlateTitan" | "chrome" | "chromeTitan">;

/** A waystation ancillaries look: a material over the standard or heavy bake. */
export type MarineLook = "voidPlate" | "chrome";

const BAKE_BY_MODEL: Record<MarineModelKey, MarineBakeKey> = {
  standard: "standard",
  heavy: "heavy",
  lancet: "lancet",
  lancetTitan: "lancetTitan",
  planetaryDefense: "planetaryDefense",
  voidPlate: "standard",
  voidPlateTitan: "heavy",
  chrome: "standard",
  chromeTitan: "heavy"
};

/** Which baked model (and so which .glb) a model key wears. */
export const marineModelBake = (model: MarineModelKey): MarineBakeKey => BAKE_BY_MODEL[model];

/** The material look a model key wears over its bake, or undefined for the bake's own. */
export const marineModelLook = (model: MarineModelKey): MarineLook | undefined => {
  if (model === "voidPlate" || model === "voidPlateTitan") return "voidPlate";
  if (model === "chrome" || model === "chromeTitan") return "chrome";
  return undefined;
};

/** One empty slot per model, for the overlays that pool soldiers by model.
 * Each look gets its own pool, so its material never touches another
 * House's soldiers. */
export const perMarineModel = <T>(make: () => T): Record<MarineModelKey, T> => ({
  standard: make(),
  heavy: make(),
  lancet: make(),
  lancetTitan: make(),
  planetaryDefense: make(),
  voidPlate: make(),
  voidPlateTitan: make(),
  chrome: make(),
  chromeTitan: make()
});

/** Whether a model's bake carries the _MASK surface classes (bare metal,
 * glow) that createMarineMaterial reads; only the original marine lacks it. */
export const marineModelSurfaceMasked = (model: MarineModelKey): boolean => marineModelBake(model) !== "standard";

/** The models to try for `model`, best first, while it loads or if it
 * failed: a titanium squad always falls back to another titanium look (the
 * heavy armour) before the standard marine, so a loading or missing paid
 * model never hides a Titanium Weapons Factory. */
export const marineModelFallbacks = (model: MarineModelKey): readonly MarineModelKey[] => {
  switch (model) {
    case "lancetTitan": return ["lancetTitan", "heavy", "standard"];
    case "heavy": return ["heavy", "standard"];
    case "lancet": return ["lancet", "standard"];
    case "planetaryDefense": return ["planetaryDefense", "standard"];
    case "voidPlateTitan": return ["voidPlateTitan", "heavy", "standard"];
    case "chromeTitan": return ["chromeTitan", "heavy", "standard"];
    case "voidPlate": return ["voidPlate", "standard"];
    case "chrome": return ["chrome", "standard"];
    case "standard": return ["standard"];
  }
};

/** A Titanium Weapons Factory always shows as titanium plate -- bulky
 * armour edged in bare metal -- because that is how a rival reads the
 * factory's combat bonus, and a paid look must never hide strength
 * (docs/gdd.md §8). The Lancet guard has its own titanium version, and
 * the waystation looks are worn over the heavy armour itself.
 * Planetary Defense owns no factories and shows no House look: its squads
 * always wear the sentry, so the soldiers that fight and march are the ones
 * that patrol its camps. */
export const marineModelFor = (gear: SquadGear | undefined): MarineModelKey => {
  if (gear?.planetaryDefense === true) return "planetaryDefense";
  const titanium = gear?.titanium === true;
  switch (gear?.skin) {
    case "ancillaries-lancet-guard": return titanium ? "lancetTitan" : "lancet";
    case "ancillaries-void-plate": return titanium ? "voidPlateTitan" : "voidPlate";
    case "ancillaries-chrome": return titanium ? "chromeTitan" : "chrome";
    default: return titanium ? "heavy" : "standard";
  }
};

/** Per-side gear on a battle/skirmish render entry; absent = no factories. */
export type SquadGearFields = {
  attackerGear?: SquadGear;
  defenderGear?: SquadGear;
};

export const ownedFactories = (gear: SquadGear | undefined): WeaponsFactoryKind[] =>
  WEAPONS_FACTORY_KINDS.filter((kind) => gear?.[kind] === true);

/** Gear from a set of owned structure types (e.g. the local player's own
 * tiles, which the client sees directly). */
export const squadGearFromStructures = (owned: ReadonlySet<string>): SquadGear => {
  const gear: SquadGear = {};
  for (const kind of WEAPONS_FACTORY_KINDS) if (owned.has(STRUCTURE_BY_FACTORY[kind])) gear[kind] = true;
  return gear;
};

export const squadGearFromWire = (wire: WireWarGear | undefined): SquadGear => {
  const gear: SquadGear = {};
  for (const kind of WEAPONS_FACTORY_KINDS) if (wire?.[WIRE_FLAG_BY_FACTORY[kind]] === true) gear[kind] = true;
  return gear;
};
