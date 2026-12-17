class_name HudPanelIntegrityShape
extends RefCounted
## Empire shape figures for the Integrity panel, on the tiles this client
## holds: open sides per tile (client-defensibility-tile.ts), the panel's
## side counts and tips (client-defensibility-html.ts defensibilityBreakdown),
## weak tiles with their reasons (client-defensibility-weak-tiles.ts) and
## holes (client-integrity-shape.ts). Water and mountains block; land you
## don't own is open.

const SIDES := [["north", 0, -1], ["east", 1, 0], ["south", 0, 1], ["west", -1, 0]]
const TERRAIN := ["SEA", "LAND", "MOUNTAIN", "COASTAL_SEA"]
const MIN_GARRISON_SHARE := 0.1

var session: LiveSession
var world: WorldData
var me := ""


func _init(live: LiveSession) -> void:
	session = live
	world = live.world
	me = live.self_id


func index_at(x: int, y: int) -> int:
	return world.index_of(posmod(x, world.width), posmod(y, world.height))


func owned_at(x: int, y: int) -> bool:
	var tile := session.tile(index_at(x, y))
	return String(tile.get("ownerId", "")) == me and String(tile.get("terrain", "")) == "LAND"


func terrain_at(x: int, y: int) -> String:
	var index := index_at(x, y)
	var tile := session.tile(index)
	if tile.has("terrain"):
		return String(tile["terrain"])
	var code := int(world.terrain[index]) if index < world.terrain.size() else 1
	return TERRAIN[code] if code < TERRAIN.size() else "LAND"


static func blocks(terrain: String) -> bool:
	return terrain in ["SEA", "COASTAL_SEA", "MOUNTAIN"]


## Every owned land tile index.
func own_tiles() -> Array:
	var out: Array = []
	for index: int in session.tiles:
		var tile: Dictionary = session.tiles[index]
		if String(tile.get("ownerId", "")) == me and String(tile.get("terrain", "")) == "LAND":
			out.append(index)
	return out


func open_sides(index: int) -> Array:
	var x := index % world.width
	var y := index / world.width
	var out: Array = []
	for side: Array in SIDES:
		var nx: int = x + side[1]
		var ny: int = y + side[2]
		if owned_at(nx, ny) or blocks(terrain_at(nx, ny)):
			continue
		out.append(side[0])
	return out


## Open, internal and wall sides, and the tips the panel lists.
func breakdown(tiles: Array) -> Dictionary:
	var exposed := 0
	var internal := 0
	var shield := 0
	var settled := 0
	for index: int in tiles:
		var x := index % world.width
		var y := index / world.width
		if String(session.tile(index).get("ownershipState", "")) == "SETTLED":
			settled += 1
		for side: Array in SIDES:
			if owned_at(x + side[1], y + side[2]):
				internal += 1
			elif blocks(terrain_at(x + side[1], y + side[2])):
				shield += 1
			else:
				exposed += 1
	var border := shield + exposed
	var tips: Array = []
	if exposed > shield:
		tips.append("Build next to water or mountains. They work like walls that enemies can't walk through.")
	if tiles.size() > 0 and float(exposed) / tiles.size() > 1.6:
		tips.append("Your land is too long and thin. Fill the gaps so your shape looks like a fat blob, not a snake.")
	if internal < border * 1.4:
		tips.append("Fat blobs are safer than long lines. Connect your scattered tiles into one big chunk.")
	if tiles.size() > 0 and float(settled) / tiles.size() < MIN_GARRISON_SHARE:
		tips.append("Garrison at least %d%% of your land to avoid the penalty." % roundi(MIN_GARRISON_SHARE * 100.0))
	if tips.is_empty():
		tips.append("Nice shape! Keep growing in fat chunks and keep your water and mountain walls.")
	return {"exposed": exposed, "internal": internal, "shield": shield, "tips": tips}


static func _join(words: Array) -> String:
	if words.size() <= 1:
		return String(words[0]) if words.size() == 1 else ""
	return "%s and %s" % [", ".join(PackedStringArray(words.slice(0, -1))), words[-1]]


## weakTileReason: "3 open sides: north, east (unclaimed land) and south (rival land)".
func reason(index: int, sides: Array) -> String:
	var groups := {}
	var order: Array = []
	var x := index % world.width
	var y := index / world.width
	for side: Array in SIDES:
		if not (side[0] in sides):
			continue
		var neighbour := session.tile(index_at(x + side[1], y + side[2]))
		var kind := "unexplored land" if neighbour.is_empty() else ("rival land" if String(neighbour.get("ownerId", "")) != "" else "unclaimed land")
		if not groups.has(kind):
			groups[kind] = []
			order.append(kind)
		groups[kind].append(side[0])
	var parts: Array = []
	for kind: String in order:
		parts.append("%s (%s)" % [_join(groups[kind]), kind])
	var lead := "" if String(session.tile(index).get("ownershipState", "")) == "SETTLED" else "Ungarrisoned · "
	return "%s%d open sides: %s" % [lead, sides.size(), _join(parts)]


## Tiles with 2+ open sides (3+ critical), weakest first, then nearest `from`.
func weak_entries(tiles: Array, from: Variant = null) -> Array:
	var out: Array = []
	for index: int in tiles:
		var sides := open_sides(index)
		if sides.size() < 2:
			continue
		var x := index % world.width
		var y := index / world.width
		var distance := 0.0
		if from is Vector2:
			var dx := absf(x - from.x)
			var dy := absf(y - from.y)
			dx = minf(dx, world.width - dx)
			dy = minf(dy, world.height - dy)
			distance = dx * dx + dy * dy
		out.append({"x": x, "y": y, "critical": sides.size() >= 3, "sides": sides.size(), "reason": reason(index, sides), "distance": distance})
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		if a["sides"] != b["sides"]:
			return a["sides"] > b["sides"]
		if a["distance"] != b["distance"]:
			return a["distance"] < b["distance"]
		if a["y"] != b["y"]:
			return a["y"] < b["y"]
		return a["x"] < b["x"])
	return out


## isIntegrityHoleAt: land not yours with 3+ sides on yours, or 2+ with the rest walls.
func is_hole(x: int, y: int) -> bool:
	if owned_at(x, y):
		return false
	var mine := 0
	for side: Array in SIDES:
		if owned_at(x + side[1], y + side[2]):
			mine += 1
	if mine < 2 or terrain_at(x, y) != "LAND":
		return false
	if mine >= 3:
		return true
	for side: Array in SIDES:
		if not owned_at(x + side[1], y + side[2]) and not blocks(terrain_at(x + side[1], y + side[2])):
			return false
	return true


func holes(tiles: Array) -> Array:
	var seen := {}
	var out: Array = []
	for index: int in tiles:
		var x := index % world.width
		var y := index / world.width
		for side: Array in SIDES:
			var nx := posmod(x + side[1], world.width)
			var ny := posmod(y + side[2], world.height)
			var key := ny * world.width + nx
			if seen.has(key):
				continue
			seen[key] = true
			if is_hole(nx, ny):
				out.append(Vector2i(nx, ny))
	out.sort_custom(func(a: Vector2i, b: Vector2i) -> bool: return a.y < b.y or (a.y == b.y and a.x < b.x))
	return out
