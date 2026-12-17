class_name CombatMapAftermath
extends Node3D
## What a capture leaves on the ground (client-capture-aftermath.ts,
## client-map-3d-capture-aftermath-fx.ts, client-map-3d-wreck-overlay.ts):
## - a razed Relay Beacon or siege engine lies wrecked where it stood for its
##   24h (`razedWreck` / `razedWreckUntil`), unless something was built since;
## - while the capturing troops hold the tile (`captureHoldUntil` on a
##   FRONTIER tile): a captured fort's breached ground, a captured resource's
##   fire, a captured dock burning on its quay;
## - battle scars on ground where garrisons were overrun (`warScarLevel`,
##   `warScarUntil`, 24h), smoking and glowing for their first two hours.
## The models are the web's own (client-wreck-models/), baked to
## models/wreck-*.glb by tools/export-models.mts, with the char decals each
## model leaves stamped from the manifest's `marks`. Only visible land tiles;
## the parts are pooled per tile and rebuilt when tiles change or the
## earliest aftermath on the map ends.

const GROUND_LIFT := 0.008
const MARK_LIFT := 0.004
const MAX_MARKS := 2048
const WAR_SCAR_DURATION_MS := 86400000.0
const WAR_SCAR_FRESH_MS := 7200000.0
const WAR_SCAR_MAX_LEVEL := 5
const SIEGE_KINDS := ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"]
## Wreck variants per model (wreckModelVariants).
const VARIANTS := {"BATTLE_SCARS": 3}
const MASK := 0xFFFFFFFF

var dirty := true
var layer: CombatMapLayer
var _scenes := {}
var _marks_of := {}
## key "<tile>:<slot>" -> Node3D
var _nodes := {}
var _marks := MultiMeshInstance3D.new()
var _next_boundary := INF
var _clock := 0.0
var _focus := Vector3(INF, 0, INF)


func setup(owner_layer: CombatMapLayer) -> void:
	layer = owner_layer
	var manifest: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://models/manifest.json"))
	if manifest is Dictionary:
		for name: String in manifest:
			if name.begins_with("wreck-"):
				_marks_of[name] = manifest[name].get("marks", [])
	var plane := PlaneMesh.new()
	plane.size = Vector2(2, 2)
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	material.albedo_texture = char_texture()
	plane.material = material
	_marks.multimesh = MultiMesh.new()
	_marks.multimesh.transform_format = MultiMesh.TRANSFORM_3D
	_marks.multimesh.mesh = plane
	_marks.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_marks)


## createCharTexture: ragged brown-black char breaking up toward a soft edge.
static func char_texture() -> ImageTexture:
	var size := 64
	var image := Image.create(size, size, false, Image.FORMAT_RGBA8)
	for y in size:
		for x in size:
			var u := float(x) / (size - 1) * 2.0 - 1.0
			var v := float(y) / (size - 1) * 2.0 - 1.0
			var r := Vector2(u, v).length()
			var ragged := 0.55 * _smooth(x / 6.0, y / 6.0) + 0.3 * _smooth(x / 2.5 + 9.0, y / 2.5 + 3.0)
			var alpha := clampf((1.0 - r) * 1.9 - 0.35 + ragged * 0.75 - r * ragged * 0.6, 0.0, 1.0)
			var ash := 40.0 if _smooth(x / 1.7 + 4.0, y / 1.7) > 0.82 and r > 0.35 else 0.0
			image.set_pixel(x, y, Color8(int(26 + ash), int(21 + ash), int(17 + ash), roundi(alpha * 235)))
	return ImageTexture.create_from_image(image)


static func _noise(x: float, y: float) -> float:
	var v := sin(x * 12.9898 + y * 78.233) * 43758.5453
	return v - floor(v)


static func _smooth(x: float, y: float) -> float:
	var ix := floorf(x)
	var iy := floorf(y)
	var fx := x - ix
	var fy := y - iy
	var a := _noise(ix, iy)
	var b := _noise(ix + 1, iy)
	var c := _noise(ix, iy + 1)
	var d := _noise(ix + 1, iy + 1)
	return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy


## What wrecks lie on a tile now: [[model name, seed, yaw or NAN], ...].
static func wrecks_for(tile: Dictionary, now: float, wx: int, wy: int) -> Array:
	var out: Array = []
	var seed := ((wx * 73856093) ^ (wy * 19349663)) & MASK
	var level := live_scar_level(tile, now)
	if level > 0:
		var fresh := float(tile["warScarUntil"]) - WAR_SCAR_DURATION_MS + WAR_SCAR_FRESH_MS > now
		out.append(["battle-scars-%d-%%d%s" % [level, "-fresh" if fresh else ""], seed, NAN])
	var held := String(tile.get("ownershipState", "")) == "FRONTIER" and float(tile.get("captureHoldUntil", 0)) > now
	if held and tile.has("resource"):
		out.append(["resource-fire-%d", seed + 1, NAN])
	if held and String(tile.get("dockId", "")) != "":
		out.append(["dock-fire-%d", seed + 4, NAN])
	var razed := String(tile.get("razedWreck", ""))
	if razed != "" and float(tile.get("razedWreckUntil", 0)) > now and not tile.has("economicStructure") and not tile.has("siegeBattery"):
		if razed == "RELAY_BEACON":
			out.append(["relay-beacon-%d", seed + 2, NAN])
		elif razed in SIEGE_KINDS:
			out.append(["siege-%s-%%d" % razed.to_lower().replace("_", "-"), seed + 3, NAN])
	var fort: Variant = tile.get("fort")
	if held and fort is Dictionary and (String(fort.get("status", "")) == "active" or (String(fort.get("status", "")) == "under_construction" and fort.has("upgradingFrom"))):
		out.append(["fort-breach-%d", seed, 0.0])
	return out


static func live_scar_level(tile: Dictionary, now: float) -> int:
	if not tile.has("warScarLevel") or float(tile.get("warScarUntil", 0)) <= now:
		return 0
	return clampi(int(floor(float(tile["warScarLevel"]))), 0, WAR_SCAR_MAX_LEVEL)


## Earliest moment the tile's look changes.
static func boundary_for(tile: Dictionary, now: float) -> float:
	var next := INF
	for key: String in ["captureHoldUntil", "razedWreckUntil", "warScarUntil"]:
		var at := float(tile.get(key, 0))
		if at > now:
			next = minf(next, at)
	var fresh := float(tile.get("warScarUntil", 0)) - WAR_SCAR_DURATION_MS + WAR_SCAR_FRESH_MS
	if fresh > now:
		next = minf(next, fresh)
	return next


func _process(delta: float) -> void:
	_clock += delta
	if _clock < 0.5:
		return
	_clock = 0.0
	var now := layer.session.now_ms()
	var focus := layer.focus()
	var moved := Vector2(focus.x - _focus.x, focus.z - _focus.z).length() > 24.0
	if not dirty and not moved and now < _next_boundary:
		return
	dirty = false
	_focus = focus
	_rebuild(now)


func _rebuild(now: float) -> void:
	var keep := {}
	var marks: Array = []
	_next_boundary = INF
	var width := layer.world.width
	for index: int in layer.scarred:
		var tile: Dictionary = layer.session.tiles.get(index, {})
		if tile.is_empty() or bool(tile.get("fogged", false)) or not layer.is_land(index):
			continue
		_next_boundary = minf(_next_boundary, boundary_for(tile, now))
		var wx := index % width
		var wy := index / width
		var slot := 0
		for wreck: Array in wrecks_for(tile, now, wx, wy):
			var hash := InsurgentPatrols._imul(int(wreck[1]), 2654435761)
			var pattern := String(wreck[0])
			var variant := hash % int(VARIANTS.get("BATTLE_SCARS" if pattern.begins_with("battle") else "", 2))
			var name := "wreck-" + pattern % variant
			var yaw := float(wreck[2]) if not is_nan(float(wreck[2])) else deg_to_rad(float((hash >> 8) % 360))
			var at := layer.ground(index, GROUND_LIFT)
			if pattern.begins_with("dock-fire"):
				# On the quay, turned toward the water (harbourFacingAt).
				at.y += 0.02
				yaw = _sea_facing(wx, wy, yaw)
			var key := "%d:%d" % [index, slot]
			var node := _place(key, name, at, yaw)
			slot += 1
			if node == null:
				continue
			keep[key] = true
			var m := 0
			for mark: Array in _marks_of.get(name, []):
				marks.append([at, yaw, mark, m])
				m += 1
	for key: String in _nodes.keys():
		if not keep.has(key):
			(_nodes[key] as Node).queue_free()
			_nodes.erase(key)
	_stamp(marks)


func _sea_facing(wx: int, wy: int, fallback: float) -> float:
	var world := layer.world
	for step: Vector2i in [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0)]:
		var at := posmod(wy + step.y, world.height) * world.width + posmod(wx + step.x, world.width)
		if world.terrain[at] == WorldData.TERRAIN_SEA or world.terrain[at] == WorldData.TERRAIN_COASTAL_SEA:
			return atan2(float(step.x), float(step.y))
	return fallback


func _place(key: String, model: String, at: Vector3, yaw: float) -> Node3D:
	var node: Node3D = _nodes.get(key)
	if node != null and String(node.get_meta("model", "")) != model:
		node.queue_free()
		_nodes.erase(key)
		node = null
	if node == null:
		var scene := _scene(model)
		if scene == null:
			return null
		node = scene.instantiate() as Node3D
		node.name = key.replace(":", "_")
		node.set_meta("model", model)
		add_child(node)
		_nodes[key] = node
	node.position = at
	node.rotation.y = yaw
	return node


func _scene(model: String) -> PackedScene:
	if not _scenes.has(model):
		var path := "res://models/%s.glb" % model
		_scenes[model] = load(path) if ResourceLoader.exists(path) else null
	return _scenes[model]


## Each model's burn marks, turned with it, each mark its own way (2.39996 rad apart).
func _stamp(marks: Array) -> void:
	var multimesh := _marks.multimesh
	multimesh.instance_count = mini(marks.size(), MAX_MARKS)
	for i in multimesh.instance_count:
		var at: Vector3 = marks[i][0]
		var yaw: float = marks[i][1]
		var mark: Array = marks[i][2]
		var offset := Vector3(float(mark[0]), 0, float(mark[1])).rotated(Vector3.UP, yaw)
		var m: int = marks[i][3]
		var basis := Basis(Vector3.UP, yaw + m * 2.39996).scaled(Vector3.ONE * float(mark[2]))
		multimesh.set_instance_transform(i, Transform3D(basis, at + offset + Vector3(0, MARK_LIFT + (m % 8) * 0.0002, 0)))
