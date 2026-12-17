class_name Territory
extends RefCounted
## Tile ownership plus the texture the terrain shader reads it from.
##
## The expansion loop here is DEMO DATA so the spike has live borders to draw:
## empires grow from real fair-spawn sites and skirmish along their fronts. It
## is not the game's rules; the real client would apply tile deltas from the
## gateway through `set_owner` instead.

const NEIGHBORS: Array[Vector2i] = [
	Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1),
	Vector2i(1, 1), Vector2i(-1, 1), Vector2i(1, -1), Vector2i(-1, -1),
]
const EMPIRE_NAMES := [
	"House Veyra", "Kestrel Compact", "Ashen Throne", "Sunward League", "Tidebound",
	"Iron Concord", "Verdant Pact", "Umbral Court", "Starfall Clans", "Gilded Reach",
	"Frostmark", "Emberwake", "Saltwind Guild", "Thornhold", "Mirefolk", "Skyforge",
]
const PLAYER := 1

signal tiles_changed(count: int)

const GARRISON_FLAG := 128
const GARRISON_RADIUS := 3

var world: WorldData
var owners := PackedByteArray()
var colors: Array[Color] = [Color.TRANSPARENT]
var tile_counts := PackedInt32Array()
var capitals := PackedInt32Array()
var image: Image
var texture: ImageTexture
var _frontiers: Array = []
var _rng := RandomNumberGenerator.new()
var _dirty := false
## Live play: server player id → empire number, and the empires' real names.
var live := false
var ids := {}
var names: Array[String] = [""]
## Live play: 1 where the tile is garrisoned (the server calls it settled).
var settled := PackedByteArray()


func setup(world_data: WorldData, empire_count: int) -> void:
	world = world_data
	owners.resize(world.width * world.height)
	image = Image.create_empty(world.width, world.height, false, Image.FORMAT_RGBA8)
	texture = ImageTexture.create_from_image(image)
	_rng.seed = world.seed
	tile_counts.resize(empire_count + 1)
	_frontiers.resize(empire_count + 1)
	var sites := _pick_spread_sites(empire_count)
	capitals.resize(empire_count + 1)
	for i in sites.size():
		var empire := i + 1
		colors.append(Color.from_hsv(fmod(0.02 + i * 0.618034, 1.0), 0.72, 0.95))
		_frontiers[empire] = PackedInt32Array()
		capitals[empire] = sites[i]
		set_owner(sites[i], empire)
		for offset in NEIGHBORS:
			var x := sites[i] % world.width + offset.x
			var y := sites[i] / world.width + offset.y
			if world.in_bounds(x, y) and world.is_land(world.index_of(x, y)):
				set_owner(world.index_of(x, y), empire)
	flush()


## Live play: one empire per player the server names, in the server's colours;
## nobody owns anything until the server says so. `styles` is the login
## message's playerStyles; `first_id` (us) becomes empire 1.
func setup_live(world_data: WorldData, styles: Array, first_id: String) -> void:
	world = world_data
	live = true
	owners.resize(world.width * world.height)
	settled.resize(world.width * world.height)
	image = Image.create_empty(world.width, world.height, false, Image.FORMAT_RGBA8)
	texture = ImageTexture.create_from_image(image)
	var ordered: Array = styles.filter(func(style: Dictionary) -> bool: return String(style.get("id", "")) == first_id)
	ordered.append_array(styles.filter(func(style: Dictionary) -> bool: return String(style.get("id", "")) != first_id))
	# The ownership texture keeps the empire number in seven bits.
	ordered = ordered.slice(0, GARRISON_FLAG - 1)
	for style: Dictionary in ordered:
		ids[String(style.get("id", ""))] = colors.size()
		colors.append(Color.from_string(String(style.get("tileColor", "#888888")), Color.GRAY))
		names.append(String(style.get("name", style.get("id", ""))))
	tile_counts.resize(colors.size())
	_frontiers.resize(colors.size())
	capitals.resize(colors.size())
	for empire in range(1, colors.size()):
		_frontiers[empire] = PackedInt32Array()
		capitals[empire] = -1


## Live play: the empire number of a server player id, adding the player if
## the login message did not name them (insurgents, late joiners).
func empire_for(id: String) -> int:
	if ids.has(id):
		return int(ids[id])
	if colors.size() >= GARRISON_FLAG:
		return 0
	ids[id] = colors.size()
	# fallbackOwnerColor: Insurgents are a light warm ash grey.
	colors.append(Color("c8c1b6") if id.begins_with("barbarian") else Color.from_hsv(fmod(colors.size() * 0.618034, 1.0), 0.5, 0.75))
	names.append("Insurgents" if id.begins_with("barbarian") else id)
	tile_counts.append(0)
	_frontiers.append(PackedInt32Array())
	capitals.append(-1)
	return colors.size() - 1


## Live play: a player changed name or colour.
func style_player(id: String, player_name: String, color: String) -> void:
	var empire := empire_for(id)
	if empire == 0:
		return
	names[empire] = player_name
	if color != "":
		colors[empire] = Color.from_string(color, colors[empire])
		for index in owners.size():
			if owners[index] == empire:
				_paint(index)
		_dirty = true
		flush()


## Live play: who holds a tile and whether it is garrisoned (settled).
func set_tile(index: int, empire: int, garrisoned: bool) -> void:
	var flag := 1 if garrisoned and empire != 0 else 0
	if owners[index] == empire and settled[index] == flag:
		return
	settled[index] = flag
	if owners[index] != empire:
		set_owner(index, empire)
	else:
		_paint(index)


func _paint(index: int) -> void:
	var empire := owners[index]
	var color := colors[empire]
	# Alpha carries the empire id, plus 128 when the tile is garrisoned.
	var key := empire + (GARRISON_FLAG if empire != 0 and is_garrisoned(index, empire) else 0)
	image.set_pixel(index % world.width, index / world.width, Color(color.r, color.g, color.b, key / 255.0))
	_dirty = true


func empire_count() -> int:
	return colors.size() - 1


func empire_name(empire: int) -> String:
	if live:
		return names[empire] if empire > 0 and empire < names.size() else "Unclaimed"
	return "Unclaimed" if empire == 0 else EMPIRE_NAMES[(empire - 1) % EMPIRE_NAMES.size()]


## Greedy farthest-point pick so demo empires start well apart.
func _pick_spread_sites(count: int) -> PackedInt32Array:
	var picked := PackedInt32Array()
	var candidates := world.spawn_sites
	if candidates.is_empty():
		return picked
	picked.append(candidates[0])
	while picked.size() < mini(count, candidates.size()):
		var best := -1
		var best_distance := -1.0
		for candidate in candidates:
			var nearest := INF
			for chosen in picked:
				var dx := float(candidate % world.width - chosen % world.width)
				var dy := float(candidate / world.width - chosen / world.width)
				nearest = minf(nearest, dx * dx + dy * dy)
			if nearest > best_distance:
				best_distance = nearest
				best = candidate
		picked.append(best)
	return picked


## Demo rule: tiles within GARRISON_RADIUS of the capital count as garrisoned.
## The real game decides this from its own state.
func is_garrisoned(index: int, empire: int) -> bool:
	if live:
		return settled[index] == 1
	var capital := capitals[empire]
	var dx := absi(index % world.width - capital % world.width)
	var dy := absi(index / world.width - capital / world.width)
	return maxi(dx, dy) <= GARRISON_RADIUS


func set_owner(index: int, empire: int) -> void:
	var previous := owners[index]
	if previous == empire:
		return
	if previous != 0:
		tile_counts[previous] -= 1
	owners[index] = empire
	if empire != 0:
		tile_counts[empire] += 1
		_frontiers[empire].append(index)
	_paint(index)


## Uploads pending ownership changes; one texture update per batch.
func flush() -> void:
	if _dirty:
		texture.update(image)
		_dirty = false


func can_claim(index: int, empire: int) -> bool:
	if not world.is_land(index) or owners[index] == empire:
		return false
	var x := index % world.width
	var y := index / world.width
	for offset in NEIGHBORS:
		var nx := x + offset.x
		var ny := y + offset.y
		if world.in_bounds(nx, ny) and owners[world.index_of(nx, ny)] == empire:
			return true
	return false


func claim(index: int, empire: int) -> bool:
	if not can_claim(index, empire):
		return false
	set_owner(index, empire)
	flush()
	tiles_changed.emit(1)
	return true


## One demo tick: each AI empire tries a few claims from random frontier tiles.
func demo_step(attempts_per_empire: int, include_player := false) -> void:
	var changed := 0
	for empire in range(1, colors.size()):
		if empire == PLAYER and not include_player:
			continue
		var frontier: PackedInt32Array = _frontiers[empire]
		for attempt in attempts_per_empire:
			if frontier.is_empty():
				break
			var slot := _rng.randi_range(0, frontier.size() - 1)
			var from := frontier[slot]
			if owners[from] != empire:
				_drop(frontier, slot)
				continue
			var offset := NEIGHBORS[_rng.randi_range(0, 7)]
			var x := from % world.width + offset.x
			var y := from / world.width + offset.y
			if not world.in_bounds(x, y):
				continue
			var target := world.index_of(x, y)
			if not world.is_land(target) or owners[target] == empire:
				if _rng.randf() < 0.12 and not _has_open_neighbor(from, empire):
					_drop(frontier, slot)
				continue
			# Neutral land falls easily; held land only sometimes, so fronts shift slowly.
			if owners[target] == 0 or _rng.randf() < 0.1:
				set_owner(target, empire)
				changed += 1
	if changed > 0:
		flush()
		tiles_changed.emit(changed)


func _drop(frontier: PackedInt32Array, slot: int) -> void:
	frontier[slot] = frontier[frontier.size() - 1]
	frontier.resize(frontier.size() - 1)


func _has_open_neighbor(index: int, empire: int) -> bool:
	var x := index % world.width
	var y := index / world.width
	for offset in NEIGHBORS:
		var nx := x + offset.x
		var ny := y + offset.y
		if world.in_bounds(nx, ny):
			var neighbor := world.index_of(nx, ny)
			if world.is_land(neighbor) and owners[neighbor] != empire:
				return true
	return false
