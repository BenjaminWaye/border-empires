class_name ChargeArea
extends RefCounted
## The ground "Show on map" shades for the focused charge, shared by the map
## layer and the panel (client-house-charges-map.ts, -landmass.ts): the
## explored tiles of a Survey, desert or tundra area (garrisoned, own frontier,
## or land the player does not hold), the explored landmass and towns of a Three
## Monumental Cities charge, the area's outline, and the point markers. Only tiles
## the player has explored are ever returned (progressive reveal).

const MAX_TINT_TILES := 4000
const MAX_TOWN_MARKERS := 24
const MAX_WALK_TILES := 80000
const REFRESH_MS := 5000.0
const SEA := [0, 3]

static var _walks := {}
static var _high_key := ""
static var _high_count := -1
static var _high_at := 0.0
static var _high := {"area": [], "towns": []}


## The point targets a ring marks: Vector2i tiles.
static func marker_tiles(st: ChargeState, charge: Dictionary) -> Array:
	if charge.is_empty():
		return []
	var kind := String(charge["kind"])
	if kind == "METROPOLIS":
		return (metropolis(st, charge)["towns"] as Array).slice(0, MAX_TOWN_MARKERS)
	if kind == "CORRECTION":
		return ChargeGuide.correction_afcs(st, charge).map(func(afc: Dictionary) -> Vector2i: return Vector2i(afc["x"], afc["y"]))
	if charge.get("areaTileKeys") is Array:
		return []
	var out: Array = []
	for target: Dictionary in charge["targets"]:
		if ChargeGuide.explored(st.session, float(target["x"]), float(target["y"])):
			out.append(Vector2i(int(target["x"]), int(target["y"])))
	return out


## Shaded tiles: [{x, y, style}] with style "garrisoned", "own" (frontier), "unowned" or "plain".
static func tint_tiles(st: ChargeState, charge: Dictionary) -> Array:
	var out: Array = []
	if charge.is_empty():
		return out
	if String(charge["kind"]) == "METROPOLIS":
		for point: Vector2i in (metropolis(st, charge)["area"] as Array).slice(0, MAX_TINT_TILES):
			out.append({"x": point.x, "y": point.y, "style": "plain"})
		return out
	if not (charge.get("areaTileKeys") is Array):
		return out
	var session := st.session
	var world := session.world
	for key: Variant in charge["areaTileKeys"]:
		if out.size() >= MAX_TINT_TILES:
			break
		var parts := String(key).split(",")
		if parts.size() != 2:
			continue
		var x := posmod(int(parts[0]), world.width)
		var y := posmod(int(parts[1]), world.height)
		var tile: Dictionary = session.tile(y * world.width + x)
		if tile.is_empty() or String(tile.get("terrain", "")) != "LAND":
			continue
		var mine := String(tile.get("ownerId", "")) == session.self_id
		var garrisoned := mine and String(tile.get("ownershipState", "")) == "SETTLED"
		out.append({"x": x, "y": y, "style": "garrisoned" if garrisoned else ("own" if mine else "unowned")})
	return out


## Tile sides on the outline of the shaded area: [{x, y, side}] where the neighbour is not shaded.
static func edges(tiles: Array, w: int, h: int) -> Array:
	var shaded := {}
	for tile: Dictionary in tiles:
		shaded[Vector2i(tile["x"], tile["y"])] = true
	var out: Array = []
	for tile: Dictionary in tiles:
		for side: Array in [["N", 0, -1], ["E", 1, 0], ["S", 0, 1], ["W", -1, 0]]:
			if not shaded.has(Vector2i(posmod(int(tile["x"]) + int(side[1]), w), posmod(int(tile["y"]) + int(side[2]), h))):
				out.append({"x": tile["x"], "y": tile["y"], "side": side[0]})
	return out


# ---- Three Monumental Cities: the explored landmass ----------------------------

static func island_id(charge: Dictionary) -> String:
	var targets: Array = charge["targets"]
	if String(charge["kind"]) != "METROPOLIS" or targets.is_empty():
		return ""
	var key := String(targets[0]["key"])
	if not key.begins_with("metropolis:"):
		return ""
	var id := key.substr(11)
	var parts := id.split(",")
	return id if parts.size() == 2 and parts[0].is_valid_int() and parts[1].is_valid_int() else ""


## Every cell (y * width + x) of the landmass whose id is `id`: 8-connected non-sea tiles, wrapping.
static func walk(world: WorldData, id: String) -> PackedInt32Array:
	var parts := id.split(",")
	var w := world.width
	var h := world.height
	var start := int(parts[1]) * w + int(parts[0])
	var cells := PackedInt32Array()
	if start < 0 or start >= world.terrain.size() or int(world.terrain[start]) in SEA:
		return cells
	var seen := PackedByteArray()
	seen.resize(w * h)
	seen[start] = 1
	cells.append(start)
	var i := 0
	while i < cells.size() and cells.size() < MAX_WALK_TILES:
		var cell := cells[i]
		i += 1
		var x := cell % w
		var y := cell / w
		for dy in range(-1, 2):
			for dx in range(-1, 2):
				if dx == 0 and dy == 0:
					continue
				var next := posmod(y + dy, h) * w + posmod(x + dx, w)
				if seen[next] == 1 or int(world.terrain[next]) in SEA:
					continue
				seen[next] = 1
				cells.append(next)
	return cells


## The explored tiles and explored towns of the charge's landmass, nearest the charge's target first.
static func metropolis(st: ChargeState, charge: Dictionary) -> Dictionary:
	var id := island_id(charge)
	if id == "":
		return {"area": [], "towns": []}
	var session := st.session
	var world := session.world
	var now := Time.get_ticks_msec()
	var key := "%d:%s" % [world.seed, id]
	if key == _high_key and session.tiles.size() == _high_count and now - _high_at < REFRESH_MS:
		return _high
	if not _walks.has(key):
		if _walks.size() >= 8:
			_walks.clear()
		_walks[key] = walk(world, id)
	var area: Array = []
	var towns: Array = []
	for cell: int in _walks[key]:
		var tile: Dictionary = session.tile(cell)
		if tile.is_empty():
			continue
		area.append(Vector2i(cell % world.width, cell / world.width))
		if tile.has("town") or tile.has("townName"):
			towns.append(Vector2i(cell % world.width, cell / world.width))
	var target: Dictionary = (charge["targets"] as Array)[0]
	var at := Vector2(float(target["x"]), float(target["y"]))
	var size := Vector2(world.width, world.height)
	var near := func(a: Vector2i, b: Vector2i) -> bool: return _dist(Vector2(a), at, size) < _dist(Vector2(b), at, size)
	area.sort_custom(near)
	towns.sort_custom(near)
	_high_key = key
	_high_count = session.tiles.size()
	_high_at = now
	_high = {"area": area, "towns": towns}
	return _high


static func _dist(a: Vector2, b: Vector2, size: Vector2) -> float:
	var dx := minf(fposmod(a.x - b.x, size.x), fposmod(b.x - a.x, size.x))
	var dy := minf(fposmod(a.y - b.y, size.y), fposmod(b.y - a.y, size.y))
	return dx * dx + dy * dy
