class_name AmbientBadges
extends Node3D
## Floating, bobbing badges over buildings:
## M42 (client-map-3d-unfed-badge-overlay.ts, placed in client-map-3d.ts): a
##   dormant structure of yours (player.dormantStructures, keys "x,y:field")
##   floats a card with the slot resource it lacks, slashed out. Towns get no
##   badge (their "Unfed" shows on the name plate, map_labels_plate.gd).
## M43 (client-map-3d-observatory-cooldown-badge-overlay.ts, placed by
##   client-map-3d-building-instances.ts): your active Aether Tower on cooldown
##   floats an hourglass above its spire; one in siphon mode a spiral.
## Cost: one MultiMesh per card; rebuilt when your player state or a tower
## tile changes and when a cooldown runs out. The bob runs in the shader.

const BADGE_SIZE := 0.36
const DORMANT_FLOAT := 1.30
## TOWER.spireTipY + 0.2 (client-map-3d-ambaric-transformer-body.ts).
const TOWER_FLOAT := 2.54
const RESOURCES := ["FOOD", "TITANIUM", "CRYSTAL", "UMBRITE"]

var game: LiveGame
var session: LiveSession
var world: WorldData
var _layers := {}
var _dirty := true
var _next_expiry := INF
var _built_at := -100000


func setup(live: LiveGame) -> void:
	game = live
	session = live.session
	world = live.world
	name = "AmbientBadges"
	session.player_changed.connect(func() -> void: _dirty = true)
	session.tiles_changed.connect(func(indices: PackedInt32Array) -> void:
		for index in indices:
			if session.observatory_tiles.has(index):
				_dirty = true
				return)


func _layer(key: String) -> MultiMeshInstance3D:
	if not _layers.has(key):
		var mat := ShaderMaterial.new()
		mat.shader = load("res://shaders/ambient_badge.gdshader")
		var texture: Texture2D
		match key:
			"cooldown":
				texture = AmbientBadgeArt.cooldown()
			"siphon":
				texture = AmbientBadgeArt.siphon()
			_:
				texture = AmbientBadgeArt.dormant(key)
		mat.set_shader_parameter("badge", texture)
		var quad := QuadMesh.new()
		quad.size = Vector2(BADGE_SIZE, BADGE_SIZE)
		_layers[key] = AmbientKit.layer(self, quad, mat)
		_layers[key].extra_cull_margin = 0.5
	return _layers[key]


func _process(_delta: float) -> void:
	if (_dirty or session.now_ms() >= _next_expiry) and Time.get_ticks_msec() - _built_at >= 250:
		_rebuild()


func _rebuild() -> void:
	_dirty = false
	_built_at = Time.get_ticks_msec()
	_next_expiry = INF
	var spots := {}
	# One badge per tile: the first resource of its first dormant field.
	var badged := {}
	for entry: Variant in session.player.get("dormantStructures", []):
		if not entry is Dictionary:
			continue
		var key := String(entry.get("key", ""))
		var resources: Array = entry.get("resources", [])
		var at := key.substr(0, key.rfind(":")).split(",")
		if at.size() != 2 or resources.is_empty() or not String(resources[0]) in RESOURCES:
			continue
		var index := AmbientKit.wrap_index(world, int(at[0]), int(at[1]))
		if badged.has(index) or not session.tiles.has(index) or world.terrain[index] != WorldData.TERRAIN_LAND:
			continue
		badged[index] = true
		_spot(spots, String(resources[0]), AmbientKit.centre(world, index, DORMANT_FLOAT))
	var now := session.now_ms()
	for index: int in session.observatory_tiles:
		var state := session.tile(index)
		if bool(state.get("fogged", false)):
			continue  # remembered towers stand still, without badges
		var tower: Dictionary = state["observatory"]
		var until := float(tower.get("cooldownUntil", 0))
		if String(state.get("ownerId", "")) == session.self_id and String(tower.get("status", "")) == "active" and until > now:
			_spot(spots, "cooldown", AmbientKit.centre(world, index, TOWER_FLOAT))
			_next_expiry = minf(_next_expiry, until)
		elif bool(tower.get("siphon", false)):
			_spot(spots, "siphon", AmbientKit.centre(world, index, TOWER_FLOAT))
	for key: String in _layers:
		if not spots.has(key):
			_layers[key].multimesh.instance_count = 0
	for key: String in spots:
		var multimesh := _layer(key).multimesh
		var at: Array = spots[key]
		multimesh.instance_count = at.size()
		for i in at.size():
			multimesh.set_instance_transform(i, Transform3D(Basis(), at[i]))


static func _spot(spots: Dictionary, key: String, at: Vector3) -> void:
	if not spots.has(key):
		spots[key] = []
	spots[key].append(at)
