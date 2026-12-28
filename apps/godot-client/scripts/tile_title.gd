class_name TileTitle
extends RefCounted
## The tile bar's header as the web words it: the title
## (client-tile-menu-title.ts tileMenuTitleForTile), the ownership subtitle
## and its help text (client-tile-menu-view.ts ownerLabel,
## client-tile-menu-ownership-help.ts), and the terrain name
## (client-app-runtime-display-support.ts terrainLabel / biomeLabel).

## Network resources are named, the rest are tokens (client-map-display.ts resourceLabel).
const RESOURCE_LABELS := {"FARM": "GRAIN", "LUXURY_BIOTA": "Sedative biota", "PRECURSOR_SALVAGE": "Precursor salvage"}
## Visual biome codes of the /world-layers biome layer (world-layers.ts BIOME_CODES).
const NAMED_VISUAL := {5: "JUNGLE", 6: "MARSH", 7: "SNOW"}
const SAND_CODES := [1, 2]
const TUNDRA_CODE := 3
const PLAINS_CODES := [4, 9]
const GRASSLAND_CODE := 8
## OwnershipHelpKind -> [name, text]; "last-seen-unclaimed" is explained only on its own tile.
## LAST_SEEN_UNCLAIMED_LABEL: a fogged neutral tile may have been claimed since.
const LAST_SEEN_UNCLAIMED := "Last seen unclaimed"
## [kind, name, text, only when current].
const HELP := [
	["last-seen-unclaimed", LAST_SEEN_UNCLAIMED, "In fog: it may have an owner now.", true],
	["unclaimed", "Unclaimed", "Nobody owns it. Claim it to turn it into frontier."],
	["frontier", "Frontier", "Yours, but it has no real defense yet and produces nothing. Garrison it to gain defense. Plain land garrisons only inside your reach; a Relay Beacon extends it."],
	["settled", "Garrisoned", "Fully part of your empire: defended, and its town, resource or buildings work for you."],
]


## prettyToken: "GREAT_CITY" -> "Great City".
static func pretty(value: String) -> String:
	var parts := PackedStringArray()
	for part in value.to_lower().split("_"):
		parts.append(part.left(1).to_upper() + part.substr(1))
	return " ".join(parts)


static func _water(world: WorldData, x: int, y: int) -> bool:
	var code := world.terrain[world.index_of(posmod(x, world.width), posmod(y, world.height))]
	return code == WorldData.TERRAIN_SEA or code == WorldData.TERRAIN_COASTAL_SEA


## isCoastalLandAt: land with water on one of its four sides. landBiomeAt
## calls every such tile COASTAL_SAND, whatever the map draws there.
static func coastal(world: WorldData, index: int) -> bool:
	var x := index % world.width
	var y := index / world.width
	return world.terrain[index] == WorldData.TERRAIN_LAND and (_water(world, x, y - 1) or _water(world, x + 1, y) or _water(world, x, y + 1) or _water(world, x - 1, y))


## isForestTileAt: the mechanical biome is GRASS and its shade is DARK (the
## layer stores LIGHT as 1). Jungle is drawn from dark tropical grass.
static func forest(world: WorldData, index: int) -> bool:
	if world.terrain[index] != WorldData.TERRAIN_LAND or coastal(world, index):
		return false
	var code := world.biome[index]
	return world.shade[index] == 0 and (code == 0 or code == 5 or code == GRASSLAND_CODE or code in PLAINS_CODES)


static func hills(world: WorldData, index: int) -> bool:
	return world.terrain[index] == WorldData.TERRAIN_LAND and world.hills[index] == 1


static func _biome_label(world: WorldData, index: int) -> String:
	var code := world.biome[index]
	if NAMED_VISUAL.has(code):
		return NAMED_VISUAL[code]
	if code in SAND_CODES or coastal(world, index):
		return "SAND"
	if code == TUNDRA_CODE:
		return "TUNDRA" if world.shade[index] == 1 else "TUNDRA FOREST"
	if forest(world, index):
		return "FOREST"
	if code in PLAINS_CODES:
		return "PLAINS"
	return "GRASSLAND" if code == GRASSLAND_CODE else "GRASS"


## terrainLabel: "GRASSLAND", "FOREST", "SAND HILLS", "SEA", "MOUNTAIN".
static func terrain_label(world: WorldData, index: int) -> String:
	match world.terrain[index]:
		WorldData.TERRAIN_SEA:
			return "SEA"
		WorldData.TERRAIN_COASTAL_SEA:
			return "COASTAL_SEA"
		WorldData.TERRAIN_MOUNTAIN:
			return "MOUNTAIN"
	var base := _biome_label(world, index)
	if not hills(world, index):
		return base
	return "HILLS" if base in ["GRASS", "PLAINS", "GRASSLAND"] else base + " HILLS"


## tileMenuTitleForTile: the town's name, the AFC, a dock, the resource, or the terrain.
static func title_label(world: WorldData, state: Dictionary, index: int) -> String:
	var town: Dictionary = state.get("town", {}) if state.get("town") is Dictionary else {}
	if not town.is_empty() or state.has("townName"):
		var name := String(state.get("townName", town.get("name", "")))
		if name != "":
			return name
		var tier := String(town.get("populationTier", state.get("townPopulationTier", "")))
		return pretty("SETTLEMENT" if tier == "SETTLEMENT" else String(town.get("type", state.get("townType", ""))))
	if state.has("afc"):
		return "Automated Fabrication Complex"
	if state.has("dockId"):
		return "Dock"
	var resource := String(state.get("resource", ""))
	if resource != "":
		return pretty(String(RESOURCE_LABELS.get(resource, resource)))
	return terrain_label(world, index)


## The desert or tundra a kept House Charge names (UnlockWatch.place_name), else title_label.
static func place_or_label(session: LiveSession, world: WorldData, state: Dictionary, index: int) -> String:
	var place := UnlockWatch.place_name(ChargeState.of(session).charges(), world, state, index)
	return place if place != "" else title_label(world, state, index)


## ownerLabel: "Open sea", "Unclaimed", "Your frontier", "Your garrisoned land" or the owner's name.
static func owner_label(world: WorldData, state: Dictionary, index: int, me: String, owner_name: String) -> String:
	var terrain := world.terrain[index]
	if terrain == WorldData.TERRAIN_SEA or terrain == WorldData.TERRAIN_COASTAL_SEA:
		return "Open sea"
	var owner := String(state.get("ownerId", ""))
	if owner == "":
		return LAST_SEEN_UNCLAIMED if bool(state.get("fogged", false)) else "Unclaimed"
	if owner == me:
		return "Your frontier" if String(state.get("ownershipState", "")) == "FRONTIER" else "Your garrisoned land"
	# A rival's land adds foreignTileOwnershipLabel (client-tile-menu-copy.ts): "Insurgents · Frontier territory".
	var held := {"SETTLED": "Garrisoned territory", "FRONTIER": "Frontier territory"}.get(String(state.get("ownershipState", "")), "") as String
	if owner_name != "" and terrain == WorldData.TERRAIN_LAND and held != "":
		return owner_name + " · " + held
	return owner_name


## The help kind behind the subtitle: "unclaimed", "frontier", "settled" or "" (none: water, mountain, foreign).
static func help_kind(world: WorldData, state: Dictionary, index: int, me: String) -> String:
	if world.terrain[index] != WorldData.TERRAIN_LAND:
		return ""
	var owner := String(state.get("ownerId", ""))
	if owner == "":
		return "last-seen-unclaimed" if bool(state.get("fogged", false)) else "unclaimed"
	if owner != me:
		return ""
	return "frontier" if String(state.get("ownershipState", "")) == "FRONTIER" else "settled"


## The subtitle's expandable help (ownershipHelpSubtitleHtml): the tile's own
## state first, marked current, then the others. [{name, text, current}].
static func ownership_help(kind: String) -> Array:
	var out: Array = []
	if kind == "":
		return out
	for entry: Array in HELP:
		if entry[0] == kind:
			out.append({"name": entry[1], "text": entry[2], "current": true})
	for entry: Array in HELP:
		if entry[0] != kind and entry.size() < 4:
			out.append({"name": entry[1], "text": entry[2], "current": false})
	return out
