class_name BldyLinks
extends Node3D
## M56: district links and refinery goods on the map. The web draws one pipe
## network (district-links-3d.ts): a dark pipe with two brass rails and a lit
## core per edge, a post at every junction; a line that had to go underground
## (buried) shows as a thin dotted run only while its town is selected. Lit
## cores are warm for an active building, brass-white on the selected town and
## grey when it is off. Edges come from the district network (bldy_district.gd)
## and the refinery supply lines (bldy_supply.gd), rebuilt a moment after the
## tiles that decide them change, never per frame. Goods: bldy_goods.gd.
## The rest of the district art (the buildings themselves) is Sites' models.

const REBUILD_DELAY := 0.4
const MAX_EDGES := 600  # the web's maxTiles * 24, bounded for phones
const LIFT := 0.016 + 0.075  # DISTRICT_BASE_LIFT + DISTRICT_PORT_Y
const BODY_RADIUS := 0.014
const BURIED_RADIUS := 0.003
const RAIL_RADIUS := 0.004
const LIGHT_RADIUS := 0.0035
const ACTIVE := Color("#c6a871")
const SELECTED := Color("#fff0b5")
const IDLE := Color("#494641")

var game: LiveGame
var world: WorldData
var refinery: BldyRefinery
var goods := BldyGoods.new()
var district: BldyDistrict
## Tile index -> true for every known district building or project.
var _district_tiles := {}
var _edges: Array = []
var _selected_town := ""
var _queued := false
var _body: MultiMeshInstance3D
var _rail: MultiMeshInstance3D
var _light: MultiMeshInstance3D


static func attach(live: LiveGame, source: BldyRefinery) -> BldyLinks:
	var node := BldyLinks.new()
	node.name = "BldyLinks"
	node.game = live
	node.world = live.world
	node.refinery = source
	node.district = BldyDistrict.new(live.session, live.world)
	live.add_child(node)
	node._build_meshes()
	node.add_child(node.goods)
	node.goods.setup(live.world, node.surface_at)
	live.session.tiles_changed.connect(node._on_tiles_changed)
	source.changed.connect(func(_indices: Array) -> void: node._queue())
	for index: int in live.session.tiles:
		if BldyDistrict.record_of(live.session.tile(index)).size() > 0:
			node._district_tiles[index] = true
	if not node._district_tiles.is_empty():
		node._queue()
	node.set_process(false)
	if live.host._args.has("bldy-test"):
		live.get_tree().create_timer(4.0).timeout.connect(BldyTest.inject.bind(live))
	return node


func _make(material: StandardMaterial3D, colors := false) -> MultiMeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = 1.0
	mesh.bottom_radius = 1.0
	mesh.height = 1.0
	mesh.radial_segments = 6
	mesh.rings = 1
	mesh.material = material
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = colors
	multimesh.mesh = mesh
	var node := MultiMeshInstance3D.new()
	node.multimesh = multimesh
	node.custom_aabb = AABB(Vector3(-4, -2, -4), Vector3(world.width + 8, 12, world.height + 8))
	add_child(node)
	return node


func _build_meshes() -> void:
	var dark := StandardMaterial3D.new()
	dark.albedo_color = Color("#32353b")
	dark.metallic = 0.6
	dark.roughness = 0.48
	var brass := StandardMaterial3D.new()
	brass.albedo_color = Color("#bc9653")
	brass.metallic = 0.7
	brass.roughness = 0.45
	var glow := StandardMaterial3D.new()
	glow.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	glow.vertex_color_use_as_albedo = true
	_body = _make(dark)
	_rail = _make(brass)
	_light = _make(glow, true)


func _on_tiles_changed(indices: PackedInt32Array) -> void:
	var touched := false
	for index in indices:
		var has := not BldyDistrict.record_of(game.session.tile(index)).is_empty()
		if has != _district_tiles.has(index):
			touched = true
			if has:
				_district_tiles[index] = true
			else:
				_district_tiles.erase(index)
		elif has:
			touched = true  # a status, anchor or visibility change on a district tile
	if touched or not _edges.is_empty():
		_queue()


func _queue() -> void:
	if _queued:
		return
	_queued = true
	get_tree().create_timer(REBUILD_DELAY).timeout.connect(_rebuild)


func _rebuild() -> void:
	_queued = false
	if not is_inside_tree():
		return
	refinery.view.reset()
	var scene := BldySupply.scene(refinery.view.rules, refinery.statuses.values(), _traceable)
	_edges = district.build(_district_tiles.keys()) + scene["edges"]
	if _edges.size() > MAX_EDGES:
		_edges.resize(MAX_EDGES)
	goods.set_paths(scene["paths"])
	_selected_town = _selected()
	_draw()


## The segment lies on ground in sight (traceable).
func _traceable(a: Vector2, b: Vector2) -> bool:
	for n in 9:
		var p := a.lerp(b, n / 8.0)
		var state := game.session.tile(world.index_of(posmod(int(floor(p.x)), world.width), posmod(int(floor(p.y)), world.height)))
		if state.is_empty() or String(state.get("visibilityState", "")) == "FOG":
			return false
	return true


## districtSelectedTown: the selected town, or the town a selected district building serves.
func _selected() -> String:
	var selected: int = game.host.selected
	if selected < 0:
		return ""
	var state := game.session.tile(selected)
	if BldyDistrict.tier_of(state) != "":
		return "%d,%d" % [selected % world.width, selected / world.width]
	var anchor: Variant = BldyDistrict.record_of(state).get("supportAnchor")
	return "%d,%d" % [int(anchor.get("x", 0)), int(anchor.get("y", 0))] if anchor is Dictionary else ""


func _process(_delta: float) -> void:
	if _selected() != _selected_town:
		_selected_town = _selected()
		_draw()


## surfaceAt (district-map-3d.ts): within 0.49 tiles of a town centre, or 0.42
## of any other district or refinery building, the pipe sits on that building's
## seat (the height the model stands at, the tile centre); elsewhere on the ground.
func surface_at(p: Vector2) -> float:
	var x := fposmod(p.x, world.width)
	var z := fposmod(p.y, world.height)
	var ix := int(floor(x))
	var iz := int(floor(z))
	var state := game.session.tile(world.index_of(mini(ix, world.width - 1), mini(iz, world.height - 1)))
	var town := BldyDistrict.tier_of(state) != ""
	var record: Variant = state.get("economicStructure")
	var site := town or not BldyDistrict.record_of(state).is_empty() or (record is Dictionary and RefineryRules.is_refinery_type(String(record.get("type", ""))))
	if site and Vector2(x - ix - 0.5, z - iz - 0.5).length() < (0.49 if town else 0.42):
		return maxf(world.height_at(ix + 0.5, iz + 0.5), 0.0)
	return maxf(world.height_at(x, z), 0.0)


func _height(p: Vector2) -> float:
	return surface_at(p) + LIFT


func _pipe(a: Vector3, b: Vector3, radius: float) -> Transform3D:
	var along := b - a
	var length := maxf(0.0001, along.length())
	var basis := Basis(Quaternion(Vector3.UP, along / length)) * Basis.from_scale(Vector3(radius, length, radius))
	return Transform3D(basis, (a + b) / 2.0)


func _draw() -> void:
	var bodies: Array = []
	var rails: Array = []
	var lights: Array = []
	var colors: Array = []
	var posts := {}
	var buried_seen := false
	for edge: Dictionary in _edges:
		if not edge["traceable"]:
			continue
		var buried: bool = edge["buried"]
		buried_seen = buried_seen or buried
		if buried and edge["townKey"] != _selected_town:
			continue
		var from: Vector2 = edge["from"]
		var to: Vector2 = edge["to"]
		# World wrapping must also choose the short end displacement.
		to = from + WorldWrap.delta(from, to, Vector2(world.width, world.height))
		var a := Vector3(from.x, _height(from), from.y)
		var b := Vector3(to.x, _height(to), to.y)
		posts["%.3f,%.3f" % [from.x, from.y]] = a
		posts["%.3f,%.3f" % [fposmod(to.x, world.width), fposmod(to.y, world.height)]] = b
		if buried:
			var steps := maxi(2, ceili(a.distance_to(b) / 0.08))
			for i in range(0, steps, 2):
				bodies.append(_pipe(a.lerp(b, float(i) / steps), a.lerp(b, float(i + 1) / steps), BURIED_RADIUS))
			continue
		bodies.append(_pipe(a, b, BODY_RADIUS))
		var across := Vector3(-(b.z - a.z), 0.0, b.x - a.x)
		across = across.normalized() * 0.023 if across.length() > 0.0 else across
		rails.append(_pipe(a + across + Vector3(0, 0.009, 0), b + across + Vector3(0, 0.009, 0), RAIL_RADIUS))
		rails.append(_pipe(a - across + Vector3(0, 0.009, 0), b - across + Vector3(0, 0.009, 0), RAIL_RADIUS))
		lights.append(_pipe(a + Vector3(0, 0.014, 0), b + Vector3(0, 0.014, 0), LIGHT_RADIUS))
		colors.append((SELECTED if edge["townKey"] == _selected_town else ACTIVE) if edge["active"] else IDLE)
	for top: Vector3 in posts.values():
		bodies.append(_pipe(Vector3(top.x, top.y - 0.075, top.z), top, BODY_RADIUS))
	_fill(_body, bodies)
	_fill(_rail, rails)
	_fill(_light, lights, colors)
	set_process(buried_seen)


func _fill(node: MultiMeshInstance3D, transforms: Array, colors := []) -> void:
	var multimesh := node.multimesh
	multimesh.instance_count = transforms.size()
	for i in transforms.size():
		multimesh.set_instance_transform(i, transforms[i])
		if i < colors.size():
			multimesh.set_instance_color(i, colors[i])
