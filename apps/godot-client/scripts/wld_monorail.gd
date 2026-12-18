class_name WldMonorail
extends Node3D
## Town links (M73): the maglev freight line the web draws between a player's
## towns (client-map-3d-monorail/, client-road-network/). The road network is
## rebuilt only when a town or a settled tile changes; the guideway and the
## traced lines only when that, or which road tiles are in sight, changes
## (both debounced). Roads show on land in sight, not on remembered land.
## Trains: WldMonoTrains; ground shadow: WldMonoShadow. Not ported: the hill cut
## under the track (the rail rides the hill's surface instead; a pad per road
## tile would carve 3-tile craters and eat the 48-pad AFC budget).

const DEBOUNCE := 0.8
const BEACON_ON := Color("#ff3b2f")
const BEACON_OFF := Color("#4a120e")

var game: LiveGame
var world: WorldData
var guideway := WldMonoGuideway.new()
var trains := WldMonoTrains.new()
var shadow := WldMonoShadow.new()
var roads := {}
## Tile index -> "owner|state|tier" of the tiles that decide the road network.
var _basis := {}
## Road tiles last drawn -> true.
var _drawn := {}
var _network_dirty := false
var _view_dirty := false
var _wait := 0.0
var _clock := 0.0


static func attach(live_game: LiveGame) -> WldMonorail:
	var node := WldMonorail.new()
	node.name = "WldMonorail"
	node.game = live_game
	node.world = live_game.world
	node.guideway.world = live_game.world
	live_game.add_child(node)
	for pool in node.guideway.pools():
		node.add_child(pool)
	node.shadow.world = live_game.world
	node.add_child(node.shadow)
	node.add_child(node.trains)
	live_game.session.tiles_changed.connect(node._on_tiles_changed)
	return node


func _on_tiles_changed(indices: PackedInt32Array) -> void:
	for index in indices:
		if index < 0 or world.terrain[index] != WorldData.TERRAIN_LAND:
			continue
		var state: Dictionary = game.session.tiles.get(index, {})
		var key := "%s|%s|%s" % [state.get("ownerId", ""), state.get("ownershipState", ""), WldRoadNet.town_tier(state)]
		if _basis.get(index, "||") != key:
			if key == "||":
				_basis.erase(index)
			else:
				_basis[index] = key
			_network_dirty = true
		if roads.has(index) and _is_drawn(index) != _drawn.has(index):
			_view_dirty = true
	if _network_dirty or _view_dirty:
		_wait = DEBOUNCE
		set_process(true)


func _is_drawn(index: int) -> bool:
	var state: Dictionary = game.session.tiles.get(index, {})
	return not state.is_empty() and String(state.get("visibilityState", "")) != "FOG"


func _ready() -> void:
	set_process(false)


func _process(delta: float) -> void:
	_clock += delta
	if _wait > 0.0:
		_wait -= delta
		if _wait <= 0.0:
			_rebuild()
		return
	# The beacons' slow double blink.
	var phase := fmod(_clock, 2.4)
	var on := phase < 0.12 or (phase > 0.3 and phase < 0.42)
	(guideway.warning as StandardMaterial3D).albedo_color = BEACON_ON if on else BEACON_OFF
	if roads.is_empty():
		set_process(false)


func _rebuild() -> void:
	if _network_dirty:
		roads = WldRoadNet.build(game.session, world)
	_network_dirty = false
	_view_dirty = false
	_drawn.clear()
	guideway.begin()
	shadow.begin()
	for index: int in roads:
		if _is_drawn(index):
			_drawn[index] = true
			guideway.add_tile(index % world.width, index / world.width, roads[index])
			shadow.add_tile(index % world.width, index / world.width, roads[index])
	guideway.flush()
	shadow.commit()
	var lines := WldMonoLines.trace(world, roads, func(index: int) -> bool: return _drawn.has(index), func(x: float, z: float) -> float: return maxf(world.height_at(posmod(x, world.width), posmod(z, world.height)), 0.0))
	trains.set_lines(lines, _livery)


## The owner's colour on a line's first tile.
func _livery(index: int) -> Color:
	var state: Dictionary = game.session.tiles.get(index, {})
	var owner_id := String(state.get("ownerId", ""))
	if owner_id == "":
		return Color("#8fa3b5")
	var territory: Territory = game.session.territory
	var empire := territory.empire_for(owner_id)
	return territory.colors[empire] if empire > 0 else Color("#8fa3b5")
