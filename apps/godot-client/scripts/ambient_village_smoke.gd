class_name AmbientVillageSmoke
extends Node3D
## M25 chimney smoke (client-map-3d-village-fx.ts, placed by
## client-map-3d-town-placement.ts and client-map-3d-capture-aftermath-fx.ts):
## pale additive puffs rise over every settled, fed, growing town
## (shouldShowTownSmoke); a town still in capture shock smokes dark from three
## columns. The puffs animate in ambient_smoke.gdshader; the CPU only places
## columns when towns change, a timer runs out, or the camera moves on.
## Cost: two MultiMesh draws; towns come from session.town_tiles.

const SMOKE_PUFFS_PER_VILLAGE := 4
const SMOKE_PUFF_RADIUS := 0.06
const SMOKE_BASE_Y := 0.35
const SMOKE_CYCLE_MS := 8500
const CAPTURED_COLUMNS_PER_TOWN := 3
const CAPTURED_PUFFS_PER_COLUMN := 6
const CAPTURED_PUFF_RADIUS := 0.075
const CAPTURED_BASE_Y := 0.32
const CAPTURED_CYCLE_MS := 6500
const CAPTURED_COLUMN_RADIUS := 0.22
## Towns drawn at once (the web draws only the visible window).
const MAX_TOWNS := 256
const MOVE_TILES := 8.0
const RECHECK_MS := 5000

var game: LiveGame
var session: LiveSession
var world: WorldData
var _smoke: MultiMeshInstance3D
var _dark: MultiMeshInstance3D
var _dirty := true
var _built_at := -100000
var _built_focus := Vector2(-1000, -1000)
var _next_boundary := INF


func setup(live: LiveGame) -> void:
	game = live
	session = live.session
	world = live.world
	name = "AmbientVillageSmoke"
	_smoke = _make_layer(SMOKE_PUFF_RADIUS, "res://shaders/ambient_smoke.gdshader", {})
	_dark = _make_layer(CAPTURED_PUFF_RADIUS, "res://shaders/ambient_smoke_dark.gdshader", {
		"tint": Color("3a3a3a"), "opacity": 0.7, "cycle_ms": float(CAPTURED_CYCLE_MS), "rise": 2.6, "drift_x": 0.12, "drift_z": 0.1,
		"scale_base": 0.7, "scale_amp": 1.4, "fade_mul": 0.85, "fade_alpha_scale": 0.7, "fade_add": 0.0})
	session.tiles_changed.connect(func(indices: PackedInt32Array) -> void:
		for index in indices:
			if session.town_tiles.has(index) or index < 0:
				_dirty = true
				return)


func _make_layer(radius: float, shader_path: String, params: Dictionary) -> MultiMeshInstance3D:
	var sphere := SphereMesh.new()
	sphere.radius = radius
	sphere.height = radius * 2.0
	sphere.radial_segments = 8
	sphere.rings = 6
	var mat := ShaderMaterial.new()
	mat.shader = load(shader_path)
	for key: String in params:
		mat.set_shader_parameter(key, params[key])
	# Puffs rise past the multimesh's bounds; grow its cull box by the rise.
	var out := AmbientKit.layer(self, sphere, mat, false, true)
	out.extra_cull_margin = 3.0
	return out


func _process(_delta: float) -> void:
	var now := Time.get_ticks_msec()
	var focus: Vector3 = game.host.rig.focus
	var moved := Vector2(focus.x, focus.z).distance_to(_built_focus) > MOVE_TILES
	if _dirty or moved or session.now_ms() >= _next_boundary or now - _built_at > RECHECK_MS:
		if now - _built_at >= 250 or moved:
			_rebuild(Vector2(focus.x, focus.z))


## shouldShowTownSmoke: settled, fed, growing land towns.
static func shows_smoke(state: Dictionary, terrain_land: bool, now: float) -> bool:
	var town: Variant = state.get("town")
	if not town is Dictionary or String(state.get("ownerId", "")) == "" or not terrain_land:
		return false
	if String(state.get("ownershipState", "")) != "SETTLED" or town.get("isFed", true) == false:
		return false
	if float(town.get("captureShockUntil", 0)) > now or float(town.get("nearbyWarPausedUntil", 0)) > now:
		return false
	return float(town.get("populationGrowthPerMinute", 0)) > 0.0


func _rebuild(focus: Vector2) -> void:
	_dirty = false
	_built_at = Time.get_ticks_msec()
	_built_focus = focus
	_next_boundary = INF
	var now := session.now_ms()
	var size := Vector2(world.width, world.height)
	var towns: Array = []
	for index: int in session.town_tiles:
		if not AmbientKit.visible_tile(session, index):
			continue
		var at := Vector2(index % world.width + 0.5, index / world.width + 0.5)
		towns.append([WorldWrap.delta(focus, at, size).length_squared(), index])
	if towns.size() > MAX_TOWNS:
		towns.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
		towns = towns.slice(0, MAX_TOWNS)
	var smoke: Array = []
	var dark: Array = []
	for entry: Array in towns:
		var index: int = entry[1]
		var state := session.tile(index)
		var town: Dictionary = state["town"]
		var land := world.terrain[index] == WorldData.TERRAIN_LAND
		for until_key: String in ["captureShockUntil", "nearbyWarPausedUntil"]:
			var until := float(town.get(until_key, 0))
			if until > now:
				_next_boundary = minf(_next_boundary, until)
		if land and shows_smoke(state, land, now):
			smoke.append(index)
		var shock := float(town.get("captureShockUntil", 0))
		if land and shock > now:
			dark.append(index)
	_place_smoke(smoke)
	_place_dark(dark)


func _seed(index: int) -> int:
	return (index % world.width) * 17 + (index / world.width) * 31


func _place_smoke(towns: Array) -> void:
	var multimesh := _smoke.multimesh
	multimesh.instance_count = towns.size() * SMOKE_PUFFS_PER_VILLAGE
	var puff := 0
	for index: int in towns:
		var seed := _seed(index)
		var base := AmbientKit.centre(world, index, SMOKE_BASE_Y)
		for i in SMOKE_PUFFS_PER_VILLAGE:
			multimesh.set_instance_transform(puff, Transform3D(Basis(), base))
			multimesh.set_instance_custom_data(puff, Color(float((seed * 73 + i * 1100) % SMOKE_CYCLE_MS), float(seed), seed * 1.7, 0.0))
			puff += 1


func _place_dark(towns: Array) -> void:
	var multimesh := _dark.multimesh
	multimesh.instance_count = towns.size() * CAPTURED_COLUMNS_PER_TOWN * CAPTURED_PUFFS_PER_COLUMN
	var puff := 0
	for index: int in towns:
		var seed := _seed(index)
		var base := AmbientKit.centre(world, index, CAPTURED_BASE_Y)
		for col in CAPTURED_COLUMNS_PER_TOWN:
			var angle := float(col) / CAPTURED_COLUMNS_PER_TOWN * TAU + seed * 0.13
			var at := base + Vector3(cos(angle), 0.0, sin(angle)) * CAPTURED_COLUMN_RADIUS
			for i in CAPTURED_PUFFS_PER_COLUMN:
				multimesh.set_instance_transform(puff, Transform3D(Basis(), at))
				multimesh.set_instance_custom_data(puff, Color(float((seed * 53 + col * 1900 + i * 1100) % CAPTURED_CYCLE_MS), float(seed + col), seed * 1.3 + col, 0.0))
				puff += 1
