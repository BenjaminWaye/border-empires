class_name CombatMapLayer
extends Node3D
## The combat side of the map layer, after the web client's true-3D overlays:
## capture aftermath and battle scars (CombatMapAftermath), pop-up marine
## squads on battle and held tiles (CombatMapMarines), companies marching to
## the front and troop boats (CombatMapTransit), the March To arrow and its
## win-chance labels (CombatMapArrow), the Insurgent fist on their frontier
## (CombatMapInsignia), frontier supply lines (CombatMapSupply) and in-flight
## action outlines (CombatMapQueued).
##
## Keeps the tile indexes those parts read, updated from tiles_changed, so
## nothing here scans the whole map per frame: `insurgent_frontier` (Insurgent
## FRONTIER tiles) and `scarred` (tiles carrying a capture hold, a razed wreck
## or war scars). Added by OrdersMap.setup.

var orders: Orders
var session: LiveSession
var world: WorldData
var motion := ScoutMotionGate.new()
## index -> true
var insurgent_frontier := {}
var scarred := {}
var insignia := CombatMapInsignia.new()
var aftermath := CombatMapAftermath.new()
var marines := CombatMapMarines.new()
var transit := CombatMapTransit.new()
var arrow := CombatMapArrow.new()
var queued := CombatMapQueued.new()
var supply := CombatMapSupply.new()


func _init(hub: Orders) -> void:
	name = "CombatMapLayer"
	orders = hub
	session = hub.session
	world = hub.world


func _ready() -> void:
	session.tiles_changed.connect(_on_tiles)
	_on_tiles(PackedInt32Array(session.tiles.keys()))  # once, at start
	for part: Node3D in [insignia, aftermath, marines, transit, arrow, queued, supply]:
		add_child(part)
		part.call("setup", self)
	var args: Dictionary = orders.game.host._args
	if args.has("combat-map-test"):
		add_child(CombatMapTest.new(self, String(args["combat-map-test"])))


func _process(_delta: float) -> void:
	motion.record_frame(Time.get_ticks_msec())


func _on_tiles(indices: PackedInt32Array) -> void:
	var now := session.now_ms()
	for index in indices:
		var tile: Dictionary = session.tiles.get(index, {})
		var owner := String(tile.get("ownerId", ""))
		if owner.begins_with("barbarian") and String(tile.get("ownershipState", "")) == "FRONTIER":
			insurgent_frontier[index] = true
		else:
			insurgent_frontier.erase(index)
		if float(tile.get("captureHoldUntil", 0)) > now or float(tile.get("razedWreckUntil", 0)) > now or float(tile.get("warScarUntil", 0)) > now:
			scarred[index] = true
		else:
			scarred.erase(index)
	insignia.dirty = true
	aftermath.dirty = true
	supply.dirty = true


## A tile's centre on the ground, the copy nearest the camera (the world wraps).
func ground(index: int, lift := 0.0) -> Vector3:
	var x := index % world.width + 0.5
	var z := index / world.width + 0.5
	return WorldWrap.near(Vector3(x, maxf(world.height_at(x, z), 0.0) + lift, z))


## A world point (tile units) on the ground, nearest the camera.
func ground_at(x: float, z: float, lift := 0.0) -> Vector3:
	return WorldWrap.near(Vector3(x, maxf(world.height_at(x, z), 0.0) + lift, z))


func color_of(player_id: String) -> Color:
	if player_id == "":
		return Color("8a8f98")
	var territory := session.territory
	return territory.colors[territory.empire_for(player_id)]


func is_land(index: int) -> bool:
	return index >= 0 and index < world.terrain.size() and world.terrain[index] == WorldData.TERRAIN_LAND


func animate() -> bool:
	return motion.should_animate()


## Where the camera looks, in tiles.
func focus() -> Vector3:
	var rig := orders.rig
	return rig.focus if rig != null else Vector3.ZERO
