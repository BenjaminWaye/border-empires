class_name TileActionAbilities
extends RefCounted
## The Aether ▸ rows aimed at one tile, worded and gated as the web's
## crystalCoreActions, createMountainAction and the mountain branch of
## client-tile-action-logic.ts menuActionsForSingleTileInner: each shows once
## its technology is known, greyed with the first reason that applies.
## Tower cooldowns and hostile tower fields are left to the server's refusal.

## id -> [label, message, technology, cost line].
const ROWS := {
	"aether_purge": ["Aether Purge", "AETHER_LANCE", "crystal-lattices", "turn enemy control neutral • 1 tower shot"],
	"aether_emp": ["Aether EMP", "AETHER_EMP", "cryptography", "disable one powered enemy structure for 20m • 1 tower shot"],
	"aether_bridge": ["Aether Bridge", "CAST_AETHER_BRIDGE", "navigation", "Free • crosses up to %d sea tiles • 1 tower shot" % TileActionCosts.AETHER_BRIDGE_MAX_SEA_TILES],
	"make_mountain": ["Create Mountain", "CREATE_MOUNTAIN", "terrain-engineering", "1 tower shot"],
	"remove_mountain": ["Remove Mountain", "REMOVE_MOUNTAIN", "terrain-engineering", "1 tower shot"],
	"survey": ["Survey Sweep", "SURVEY_SWEEP", "beacon-towers", "Free • pings hidden resources + towns in a 50x50 area • 1 tower shot"],
	"siphon": ["Siphon", "SIPHON_TILE", "logistics", "Free • 1 tower shot • drains a 3x3 until you cancel it from your tower • tower locked meanwhile"],
}
const NO_TOWER := "Need active Aether Tower in range"
const EMP_TARGETS := ["IMPERIAL_EXCHANGE", "SOVEREIGN_SIEGE_ENGINE", "AEGIS_DOME", "ASTRAL_DOCK", "AMBARIC_TRANSFORMER", "SKY_DOCK", "RESONANCE_GRID"]
const SITE_KEYS := ["town", "townName", "dockId", "fort", "siegeBattery", "observatory", "economicStructure"]


static func row(id: String, reason: String) -> Dictionary:
	var entry: Array = ROWS[id]
	return {"id": id, "label": entry[0], "detail": entry[3], "group": "ability", "disabled": reason != "", "reason": reason}


static func message(id: String) -> String:
	return String(ROWS[id][1])


static func known(session: LiveSession, id: String) -> bool:
	return TileActionCosts.ability_tech(session, String(ROWS[id][2]))


static func _sea_beside(world: WorldData, index: int) -> bool:
	var x := index % world.width
	var y := index / world.width
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			if dx == 0 and dy == 0:
				continue
			var code := world.terrain[world.index_of(posmod(x + dx, world.width), posmod(y + dy, world.height))]
			if code == WorldData.TERRAIN_SEA or code == WorldData.TERRAIN_COASTAL_SEA:
				return true
	return false


## The Remove Mountain row on a mountain tile.
static func mountain(session: LiveSession, tower: bool) -> Array:
	return [row("remove_mountain", "" if tower else NO_TOWER)] if known(session, "remove_mountain") else []


## Create Mountain, offered on every land tile once researched.
static func create_mountain(session: LiveSession, state: Dictionary, tower: bool) -> Array:
	if not known(session, "make_mountain"):
		return []
	var site := false
	for key: String in SITE_KEYS:
		site = site or state.has(key)
	return [row("make_mountain", NO_TOWER if not tower else ("Town, dock, or structure blocks terrain shaping" if site else ""))]


## Aether Purge, EMP and Bridge (crystalCoreActions), on any land tile.
static func core(session: LiveSession, world: WorldData, index: int, state: Dictionary, tower: bool, friendly: bool) -> Array:
	var out: Array = []
	var owner := String(state.get("ownerId", ""))
	var held := String(state.get("ownershipState", "")) in ["SETTLED", "FRONTIER"]
	if known(session, "aether_purge"):
		var reason := NO_TOWER if not tower else ("Cannot purge your own tiles or those of a House bound to you" if friendly else ("Target enemy garrisoned or frontier land" if owner == "" or not held else ""))
		out.append(row("aether_purge", reason))
	if known(session, "aether_emp"):
		var works: Variant = state.get("economicStructure")
		var powered: bool = works is Dictionary and (String(works.get("type", "")) in EMP_TARGETS or String(works.get("type", "")).contains("_PART_"))
		var reason := NO_TOWER if not tower else ("Cannot EMP your own tiles or those of a House bound to you" if friendly else ("Cannot EMP unclaimed land" if owner == "" else ("" if powered else "Target a powered structure or monument")))
		out.append(row("aether_emp", reason))
	if known(session, "aether_bridge"):
		out.append(row("aether_bridge", NO_TOWER if not tower else ("" if _sea_beside(world, index) else "Target must be coastal land")))
	return out


## Siphon on a rival's tile.
static func siphon(session: LiveSession, state: Dictionary) -> Array:
	if not known(session, "siphon"):
		return []
	var reason := "Already siphoned" if state.has("sabotage") else ("" if state.has("resource") or state.has("town") or state.has("townName") else "Town or resource only")
	return [row("siphon", reason)]


## Survey Sweep from our own working Aether Tower.
static func survey(session: LiveSession, state: Dictionary) -> Array:
	var tower: Variant = state.get("observatory")
	if not (tower is Dictionary) or String(tower.get("status", "")) != "active":
		return []
	return [row("survey", "" if known(session, "survey") else "Requires Augury Office")]
