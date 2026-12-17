class_name AmbientProspectClue
extends Node3D
## M44 prospect clues (client-map-3d-prospect-clue/, rules in
## client-prospect-clue.ts): land near a Titanium, Crystal or Umbrite cluster
## carries a public worldgen clue (tile.prospectSignature), drawn as props:
##   FERROUS_DUST: 4-6 grey metal flecks on the ground (Titanium).
##   REFRACTIVE_GROUND: 1-2 pale glinting shards (Crystal).
##   BLACKWOOD_CANOPY: a purple swirl rising from the forest every 5 s (Umbrite).
## Only on visible land with no feature of its own, blackwood only where the
## forest stands, and a clue retires once your techs reveal its resource.
## Cost: placed when clue tiles, techs or the camera window change; three
## MultiMesh draws; the swirl animates in ambient_swirl.gdshader.

const MAX_TILES := 400
const MOVE_TILES := 10.0
const PROP_SPREAD := 0.72
const SWIRL_BASE_Y := 0.62
const SWIRL_PERIOD_S := 5.0
const RESOURCE_OF := {"FERROUS_DUST": "titanium", "REFRACTIVE_GROUND": "crystal", "BLACKWOOD_CANOPY": "umbrite"}
const COUNTS := {"FERROUS_DUST": Vector2i(4, 6), "REFRACTIVE_GROUND": Vector2i(1, 2)}
const FEATURES := ["town", "dockId", "fort", "observatory", "siegeBattery", "economicStructure", "resource", "watchtower", "waystation", "naturalWonder"]
const NETWORK_RESOURCES := ["LUXURY_BIOTA", "PRECURSOR_SALVAGE"]
const M := 0xFFFFFFFF

var game: LiveGame
var session: LiveSession
var world: WorldData
var _flecks: MultiMeshInstance3D
var _shards: MultiMeshInstance3D
var _swirls: MultiMeshInstance3D
var _swirl_mat := ShaderMaterial.new()
var _dirty := true
var _built_focus := Vector2(-1000, -1000)
var _built_at := -100000


func setup(live: LiveGame) -> void:
	game = live
	session = live.session
	world = live.world
	name = "AmbientProspectClue"
	var fleck_mesh := SphereMesh.new()  # IcosahedronGeometry(0.028, 0): a low-poly pebble
	fleck_mesh.radius = 0.028
	fleck_mesh.height = 0.056
	fleck_mesh.radial_segments = 5
	fleck_mesh.rings = 2
	var fleck_mat := StandardMaterial3D.new()
	fleck_mat.albedo_color = Color("8e949b")
	fleck_mat.roughness = 0.55
	fleck_mat.metallic = 0.5
	_flecks = AmbientKit.layer(self, fleck_mesh, fleck_mat)
	_flecks.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var shard_mesh := SphereMesh.new()  # OctahedronGeometry(0.035, 0)
	shard_mesh.radius = 0.035
	shard_mesh.height = 0.07
	shard_mesh.radial_segments = 4
	shard_mesh.rings = 1
	var shard_mat := StandardMaterial3D.new()
	shard_mat.albedo_color = Color("cfe3e0")
	shard_mat.emission_enabled = true
	shard_mat.emission = Color("7fb8c0")
	shard_mat.emission_energy_multiplier = 0.12
	shard_mat.roughness = 0.25
	shard_mat.metallic = 0.1
	_shards = AmbientKit.layer(self, shard_mesh, shard_mat)
	_swirl_mat.shader = load("res://shaders/ambient_swirl.gdshader")
	_swirls = AmbientKit.layer(self, _spiral(), _swirl_mat, false, true)
	_swirls.extra_cull_margin = 1.0
	session.tiles_changed.connect(func(indices: PackedInt32Array) -> void:
		for index in indices:
			if session.prospect_tiles.has(index) or index < 0:
				_dirty = true
				return)
	session.tech_changed.connect(func() -> void: _dirty = true)


## The swirl's tube: 2.2 turns widening from 0.04 to 0.18, 0.32 tall.
static func _spiral() -> ArrayMesh:
	var path: Array[Vector3] = []
	var steps := 64
	for i in steps + 1:
		var t := float(i) / steps
		var angle := t * 2.2 * TAU
		var radius := 0.04 + t * 0.14
		path.append(Vector3(cos(angle) * radius, t * 0.32, sin(angle) * radius))
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	var sides := 4
	for i in steps:
		for j in sides:
			for corner: Vector2i in [Vector2i(0, 0), Vector2i(1, 0), Vector2i(1, 1), Vector2i(0, 0), Vector2i(1, 1), Vector2i(0, 1)]:
				var k := i + corner.x
				var forward := (path[mini(k + 1, steps)] - path[maxi(k - 1, 0)]).normalized()
				var side := forward.cross(Vector3.UP).normalized()
				var up := side.cross(forward)
				var a := TAU * (j + corner.y) / sides
				tool.set_uv(Vector2(float(k) / steps, 0.0))
				tool.add_vertex(path[k] + (side * cos(a) + up * sin(a)) * 0.016)
	return tool.commit()


## clueHash (client-prospect-clue.ts).
static func clue_hash(wx: int, wy: int, salt: int, mod: int) -> int:
	var h := (InsurgentPatrols._imul(wx, 73856093) ^ InsurgentPatrols._imul(wy, 19349663) ^ InsurgentPatrols._imul(salt, 83492791)) & M
	h = InsurgentPatrols._imul(h ^ (h >> 16), 0x85ebca6b)
	h = InsurgentPatrols._imul(h ^ (h >> 13), 0xc2b2ae35)
	return ((h ^ (h >> 16)) & M) % mod


static func jitter(wx: int, wy: int, salt: int) -> float:
	return clue_hash(wx, wy, salt, 1000) / 1000.0 - 0.5


## Resource categories your techs reveal (a clue for one has done its job).
func revealed() -> Dictionary:
	var out := {}
	var mine: Array = session.player.get("techIds", [])
	for tech: Variant in session.tech_catalog:
		if tech is Dictionary and String(tech.get("id", "")) in mine:
			var effects: Variant = tech.get("effects")
			if effects is Dictionary and effects.get("revealResource") is String:
				out[String(effects["revealResource"]).to_lower()] = true
	return out


## prospectClueShownOnTile.
func shown(index: int, retired: Dictionary) -> bool:
	var state := session.tile(index)
	var signature := String(state.get("prospectSignature", ""))
	if signature == "" or world.terrain[index] != WorldData.TERRAIN_LAND or bool(state.get("fogged", false)) or retired.has(RESOURCE_OF.get(signature, "")):
		return false
	for key: String in FEATURES:
		if state.has(key):
			return false
	# shouldDrawForestInstance: no structure and no network resource (both features above).
	return signature != "BLACKWOOD_CANOPY" or world.is_forest(index)


func _process(_delta: float) -> void:
	_swirl_mat.set_shader_parameter("clock_s", fmod(Time.get_unix_time_from_system(), SWIRL_PERIOD_S))
	var focus: Vector3 = game.host.rig.focus
	var moved := Vector2(focus.x, focus.z).distance_to(_built_focus) > MOVE_TILES
	if (_dirty or moved) and Time.get_ticks_msec() - _built_at >= 300:
		_rebuild(Vector2(focus.x, focus.z))


func _rebuild(focus: Vector2) -> void:
	_dirty = false
	_built_at = Time.get_ticks_msec()
	_built_focus = focus
	var retired := revealed()
	var size := Vector2(world.width, world.height)
	var tiles: Array = []
	for index: int in session.prospect_tiles:
		if shown(index, retired):
			tiles.append([WorldWrap.delta(focus, Vector2(index % world.width + 0.5, index / world.width + 0.5), size).length_squared(), index])
	if tiles.size() > MAX_TILES:
		tiles.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
		tiles = tiles.slice(0, MAX_TILES)
	var flecks: Array = []
	var shards: Array = []
	var swirls: Array = []
	for entry: Array in tiles:
		var index: int = entry[1]
		var wx := index % world.width
		var wy := index / world.width
		var signature := String(session.tile(index)["prospectSignature"])
		if signature == "BLACKWOOD_CANOPY":
			var top := maxf(AmbientKit.ground(world, wx + 0.5, wy + 0.5), AmbientKit.corner_mean(world, wx, wy))
			swirls.append([Transform3D(Basis(), Vector3(wx + 0.5, top + SWIRL_BASE_Y, wy + 0.5)), (jitter(wx, wy, 151) + 0.5) * SWIRL_PERIOD_S])
			continue
		var span: Vector2i = COUNTS[signature]
		var count := span.x + clue_hash(wx, wy, 53, span.y - span.x + 1)
		for i in count:
			var ox := jitter(wx, wy, 61 + i * 7) * PROP_SPREAD
			var oz := jitter(wx, wy, 67 + i * 7) * PROP_SPREAD
			var x := wx + 0.5 + ox
			var z := wy + 0.5 + oz
			var basis: Basis
			if signature == "FERROUS_DUST":
				var s := 0.6 + (jitter(wx, wy, 83 + i * 5) + 0.5) * 0.5
				basis = Basis(Vector3.UP, (jitter(wx, wy, 89 + i * 5) + 0.5) * TAU) * Basis.from_scale(Vector3(s, s * 0.45, s))
				flecks.append(Transform3D(basis, Vector3(x, AmbientKit.ground(world, x, z) + 0.01, z)))
			else:
				var s := 0.6 + (jitter(wx, wy, 109 + i * 3) + 0.5) * 0.3
				var axis := Vector3(jitter(wx, wy, 113 + i * 3), 0.0, jitter(wx, wy, 127 + i * 3))
				axis = axis.normalized() if axis.length_squared() > 0.0 else Vector3.RIGHT
				basis = Basis(axis, 0.35) * Basis.from_scale(Vector3(s, s * 1.5, s))
				shards.append(Transform3D(basis, Vector3(x, AmbientKit.ground(world, x, z) + 0.005, z)))
	_fill(_flecks.multimesh, flecks)
	_fill(_shards.multimesh, shards)
	var multimesh := _swirls.multimesh
	multimesh.instance_count = swirls.size()
	for i in swirls.size():
		multimesh.set_instance_transform(i, swirls[i][0])
		multimesh.set_instance_custom_data(i, Color(swirls[i][1], 0, 0, 0))


static func _fill(multimesh: MultiMesh, transforms: Array) -> void:
	multimesh.instance_count = transforms.size()
	for i in transforms.size():
		multimesh.set_instance_transform(i, transforms[i])
