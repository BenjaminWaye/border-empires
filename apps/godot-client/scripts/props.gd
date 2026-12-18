class_name Props
extends Node3D
## Everything standing on the terrain, drawn with the game's production
## models: forests, mountains, towns, docks, resource deposits, natural
## wonders, AFCs and structures. Instances are batched with MultiMesh and
## split into blocks so off-screen forest and mountain ranges are culled.

const BLOCK := 64
const DETAIL_VISIBLE_DISTANCE := 190.0
const TOWN_TIERS := ["settlement", "settlement", "settlement", "town", "town", "town", "city", "city", "great_city", "metropolis"]
const SUMMITS := ["spire", "crown", "ridge"]
const FILLERS := ["tooth", "saw", "pair"]
const DEPOSITS := {1: "umbrite", 3: "gems", 4: "titanium"}
## Structures shown around each demo capital (demo placement, not game state).
const DEMO_STRUCTURES := [
	"fort", "relay-beacon", "manufactory", "trade-nexus", "titanium-refinery", "ambaric-transformer",
	"census-hall", "harbor-exchange", "vivarium", "sky-dock", "aegis-dome", "imperial-exchange",
]

var world: WorldData
var territory: Territory
var library := ModelLibrary.new()
## model name -> Array[Transform3D], filled by _place and flushed per batch.
var _pending := {}
var mountain_models := false
## Diorama look: nothing is drawn under the storm, and no crop fields.
var fog: FogOfWar
var diorama := false
## Diorama look: forests are drawn by LeafTrees instead of the forest models.
var leaf_trees := false
var _placed := {}


func setup(world_data: WorldData, territory_state: Territory) -> void:
	world = world_data
	territory = territory_state
	library.diorama = diorama
	if not territory.live:
		_build_blocks()
		_build_towns()
		_build_docks()
		_build_capitals()
		_flush(self, 0.0)
	_build_rivers()


## Live play: places the ground detail (deposits, fishing sites) of tiles the
## storm has just cleared. Towns, docks and structures are drawn by Sites.
func add_tiles(indices: PackedInt32Array) -> void:
	for index in indices:
		if _placed.has(index):
			continue
		_placed[index] = true
		_place_tile_detail(index % world.width, index / world.width)
	if _pending.is_empty():
		return
	var batch := Node3D.new()
	add_child(batch)
	_flush(batch, DETAIL_VISIBLE_DISTANCE)


func _ground(x: float, z: float) -> Vector3:
	return Vector3(x, maxf(world.height_at(x, z), 0.0), z)


func _place(model: String, x: int, y: int, yaw: float, scale := 1.0, offset := Vector2.ZERO) -> void:
	if fog != null and not fog.is_explored(world.index_of(x, y)):
		return
	if diorama and model == "farmland-detailed":
		return
	if not _pending.has(model):
		_pending[model] = []
	var basis := Basis(Vector3.UP, yaw).scaled(Vector3.ONE * scale)
	_pending[model].append(Transform3D(basis, _ground(x + 0.5 + offset.x, y + 0.5 + offset.y)))


func _quarter_turn(x: int, y: int, salt: int) -> float:
	return floorf(WorldData.hash01(x, y, salt) * 4.0) * PI * 0.5


## Turns the pending placements into one MultiMesh per model part.
func _flush(parent: Node3D, visible_distance: float) -> void:
	for model: String in _pending:
		var transforms: Array = _pending[model]
		for part: Array in library.parts(model):
			var multimesh := MultiMesh.new()
			multimesh.transform_format = MultiMesh.TRANSFORM_3D
			multimesh.mesh = part[0]
			multimesh.instance_count = transforms.size()
			for i in transforms.size():
				multimesh.set_instance_transform(i, (transforms[i] as Transform3D) * (part[1] as Transform3D))
			var instance := MultiMeshInstance3D.new()
			instance.multimesh = multimesh
			if visible_distance > 0.0:
				instance.visibility_range_end = visible_distance
				instance.visibility_range_end_margin = 20.0
			parent.add_child(instance)
	_pending.clear()


func _is_mountain(x: int, y: int) -> bool:
	return world.terrain[WorldWrap.index(world, x, y)] == WorldData.TERRAIN_MOUNTAIN  # the world wraps


func _build_blocks() -> void:
	for by in range(0, world.height, BLOCK):
		for bx in range(0, world.width, BLOCK):
			for y in range(by, mini(by + BLOCK, world.height)):
				for x in range(bx, mini(bx + BLOCK, world.width)):
					_place_tile_detail(x, y)
			var block := Node3D.new()
			add_child(block)
			_flush(block, DETAIL_VISIBLE_DISTANCE)


func _place_tile_detail(x: int, y: int) -> void:
	var index := world.index_of(x, y)
	var pick := int(WorldData.hash01(x, y, 17) * 1000.0)
	match world.terrain[index]:
		WorldData.TERRAIN_MOUNTAIN:
			if not mountain_models:
				return
			var ring := 0
			for offset in Territory.NEIGHBORS:
				if _is_mountain(x + offset.x, y + offset.y):
					ring += 1
			var polar := y < 50 or y >= world.height - 50
			var shape: String = SUMMITS[pick % 3] if ring >= 7 else FILLERS[pick % 3]
			var role := "summit" if ring >= 7 else "filler"
			_place("mountain-%s-%s-%s" % [role, shape, "alpine" if polar else "temperate"], x, y, _quarter_turn(x, y, 19))
		WorldData.TERRAIN_LAND:
			if world.town_set.has(index) or world.dock_set.has(index):
				return
			var kind := world.resource[index]
			if DEPOSITS.has(kind):
				_place("%s-%d" % [DEPOSITS[kind], pick % 3], x, y, 0.0)
			elif kind == 2:
				_place("farmland-detailed", x, y, 0.0)
			elif kind == 5:
				_place_fishing(x, y)
			elif world.is_forest(index):
				var band := "tropical" if world.biome[index] == WorldData.BIOME_JUNGLE else "temperate"
				if leaf_trees:
					pass
				elif diorama:
					_place("forest-%s-%d" % [band, pick % 6], x, y, WorldData.hash01(x, y, 29) * TAU, 0.88 + WorldData.hash01(x, y, 31) * 0.34)
				else:
					_place("forest-%s-%d" % [band, pick % 6], x, y, _quarter_turn(x, y, 29))
		_:
			if world.resource[index] == 5:
				_place_fishing(x, y)


## A fishing site faces its water and leans toward it (WldFishing).
func _place_fishing(x: int, y: int) -> void:
	var at := WldFishing.placement(world, x, y)
	_place("fishing-site", x, y, at[0], 1.0, at[1])


## Town tier comes from the server in the real game; here it is demo data.
func _build_towns() -> void:
	for index in world.towns:
		var x := index % world.width
		var y := index / world.width
		var tier: String = TOWN_TIERS[int(WorldData.hash01(x, y, 51) * TOWN_TIERS.size())]
		_place("town-%s" % tier, x, y, _quarter_turn(x, y, 53))


func _build_docks() -> void:
	for index in world.docks:
		var x := index % world.width
		var y := index / world.width
		# The quay is modelled facing +z; turn it toward the adjacent water.
		var yaw := 0.0
		for offset: Vector2i in [Vector2i(0, 1), Vector2i(1, 0), Vector2i(0, -1), Vector2i(-1, 0)]:
			if world.terrain[WorldWrap.index(world, x + offset.x, y + offset.y)] != WorldData.TERRAIN_LAND:
				yaw = atan2(offset.x, offset.y)
				break
		_place("dock", x, y, yaw)


## An AFC on every demo capital with a ring of structures two tiles out.
func _build_capitals() -> void:
	for empire in range(1, territory.empire_count() + 1):
		var capital := territory.capitals[empire]
		var cx := capital % world.width
		var cy := capital / world.width
		_place("afc", cx, cy, 0.0)
		var slot := 0
		for dy in range(-3, 4):
			for dx in range(-3, 4):
				if maxi(absi(dx), absi(dy)) != 3 or slot >= DEMO_STRUCTURES.size() or (dx + dy) % 2 != 0:
					continue
				var x := cx + dx
				var y := cy + dy
				if not world.in_bounds(x, y):
					continue
				var index := world.index_of(x, y)
				if not world.is_land(index) or world.hills[index] == 1 or world.is_forest(index) or world.resource[index] != 0 or world.town_set.has(index) or world.dock_set.has(index):
					continue
				_place("structure-%s" % DEMO_STRUCTURES[(slot + empire) % DEMO_STRUCTURES.size()], x, y, 0.0)
				slot += 1


func _build_rivers() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for river: Array in world.rivers:
		for run: Array in river_runs(river, Vector2(world.width, world.height)):
			var points: Array[Vector3] = []
			var widths: Array[float] = []
			for node: Dictionary in run:
				var px := float(node["wx"]) + 0.5
				var pz := float(node["wy"]) + 0.5
				points.append(Vector3(px, maxf(world.height_at(px, pz), 0.0) + 0.035, pz))
				widths.append(float(node["halfWidth"]) + 0.08)
			_river_run(st, points, widths)
	var instance := MeshInstance3D.new()
	instance.mesh = st.commit()
	instance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	instance.name = "Rivers"
	add_child(instance)


func river_instance() -> MeshInstance3D:
	return get_node("Rivers")


## The game's map wraps, and a river may run off one edge and on at the other.
## Given the world's `size`, such a river stays one run, carried on past the
## edge (WorldWrap draws it on the far side too); without it, or where a river
## really jumps, the run is cut (one ribbon across the whole map was once seen
## as a stray shard at the map's edge).
static func river_runs(river: Array, size := Vector2.ZERO) -> Array:
	var runs: Array = [[]]
	for node: Dictionary in river:
		var run: Array = runs[-1]
		var at := Vector2(float(node["wx"]), float(node["wy"]))
		if not run.is_empty():
			var last := Vector2(float(run[-1]["wx"]), float(run[-1]["wy"]))
			var step := WorldWrap.delta(last, at, size) if size != Vector2.ZERO else at - last
			if absf(step.x) + absf(step.y) > 2.5:
				run = []
				runs.append(run)
			elif size != Vector2.ZERO:
				at = last + step
		var placed := node.duplicate()
		placed["wx"] = at.x
		placed["wy"] = at.y
		run.append(placed)
	return runs


func _river_run(st: SurfaceTool, points: Array[Vector3], widths: Array[float]) -> void:
	for pass_index in 2:
		points = _smooth(points)
	for i in points.size() - 1:
		var forward := (points[mini(i + 1, points.size() - 1)] - points[maxi(i - 1, 0)])
		var next_forward := (points[mini(i + 2, points.size() - 1)] - points[i])
		var side := Vector3(-forward.z, 0, forward.x).normalized() * widths[mini(i, widths.size() - 1)]
		var next_side := Vector3(-next_forward.z, 0, next_forward.x).normalized() * widths[mini(i + 1, widths.size() - 1)]
		# A run carried past the world's edge is cut there and folded back in.
		var first: Array[Vector3] = [points[i] - side, points[i] + side, points[i + 1] + next_side]
		var second: Array[Vector3] = [points[i] - side, points[i + 1] + next_side, points[i + 1] - next_side]
		for triangle: Array[Vector3] in [first, second]:
			for folded: Array in WorldWrap.fold_triangle(triangle, Vector2(world.width, world.height)):
				for vertex: Vector3 in folded:
					st.set_normal(Vector3.UP)
					st.add_vertex(vertex)


## Corner-relaxing pass so tile-stepped river paths read as curves.
func _smooth(points: Array[Vector3]) -> Array[Vector3]:
	if points.size() < 3:
		return points
	var out: Array[Vector3] = [points[0]]
	for i in range(1, points.size() - 1):
		out.append(points[i - 1] * 0.25 + points[i] * 0.5 + points[i + 1] * 0.25)
	out.append(points[points.size() - 1])
	return out
