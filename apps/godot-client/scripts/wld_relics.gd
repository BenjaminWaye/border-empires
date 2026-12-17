class_name WldRelics
extends Node
## M70: the relic site (client-relic-overlay/relic-map-overlay.ts). The game has
## no natural wonders; only a tile whose naturalWonder has relicVersion 1 shows
## the weathered ziggurat (models relic-core, baked from relic-core-geometry.ts),
## on a foundation at the highest corner of the 4x4 corners around the tile.
## An owned site flies the owner's banner (hoists over 1.6 s when the owner
## changes); a garrisoned (SETTLED, in sight) site has live lights flickering;
## a depleted relic wears the "Depleted" plate. Every relic type is drawn alike,
## the Concordance Resonator (WATCHTOWER_ENGINE) included. Remembered (fogged)
## sites draw the same, ungarrisoned.

const HOIST_MS := 1600.0
const SURFACES := [["#465760", 0.12], ["#a3afb0", 0.08], ["#586366", 0.30], ["#9b7750", 0.20]]
const AGED := preload("res://shaders/wld_relic_aged.gdshader")
const CLOTH := preload("res://shaders/wld_relic_cloth.gdshader")

var game: LiveGame
var world: WorldData
## Tile index -> {root, mast, cloth, cloth_mat, light_live, hoist_at, owner}.
var _sites := {}
## Tile index -> last owner id (a changed owner restarts the hoist).
var _owners := {}
var _core_materials: Array = []
var _live_material := StandardMaterial3D.new()
var _idle_material := StandardMaterial3D.new()
var _cloth_mesh: ArrayMesh
var _marker_texture: ViewportTexture
var _marker_port: SubViewport
var _live_count := 0
var _marks_pending := false


static func attach(live_game: LiveGame) -> WldRelics:
	var node := WldRelics.new()
	node.name = "WldRelics"
	node.game = live_game
	node.world = live_game.world
	live_game.add_child(node)
	live_game.session.tiles_changed.connect(node._on_tiles_changed)
	live_game.session.player_changed.connect(node._marks_dirty)
	return node


func _ready() -> void:
	for entry: Array in SURFACES:
		var material := ShaderMaterial.new()
		material.shader = AGED
		material.set_shader_parameter("base_color", Color(entry[0]))
		material.set_shader_parameter("metal", entry[1])
		_core_materials.append(material)
	var recess := StandardMaterial3D.new()
	recess.albedo_color = Color("#202b2e")
	_core_materials.append(recess)
	for material: StandardMaterial3D in [recess, _live_material, _idle_material]:
		material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		material.cull_mode = BaseMaterial3D.CULL_DISABLED
	_idle_material.albedo_color = Color("#414538")
	_live_material.albedo_color = Color("#b8bf86")
	_cloth_mesh = _build_cloth()
	_build_marker()
	set_process(false)


func _process(_delta: float) -> void:
	var now := game.session.now_ms()
	var flicker := 0.79 + sin(now * 0.0008) * 0.07 + sin(now * 0.0031) * 0.015
	_live_material.albedo_color = Color(flicker * 0.72, flicker * 0.77, flicker * 0.45)
	var hoisting := false
	for index: int in _sites:
		var site: Dictionary = _sites[index]
		if site["hoist_at"] >= 0.0 and site["root"].visible:
			var progress := clampf((now - site["hoist_at"]) / HOIST_MS, 0.02, 1.0)
			_place_flag(site, progress)
			hoisting = hoisting or progress < 1.0
			if progress >= 1.0:
				site["hoist_at"] = -1.0
	set_process(_live_count > 0 or hoisting)


func _on_tiles_changed(indices: PackedInt32Array) -> void:
	for index in indices:
		if index >= 0:
			_draw(index)


## Minimap badges (MinimapRelics), rebuilt once per frame at most.
func _marks_dirty() -> void:
	if not _marks_pending:
		_marks_pending = true
		_rebuild_marks.call_deferred()


func _rebuild_marks() -> void:
	_marks_pending = false
	MinimapRelics.rebuild(game.session, world, _sites)


## The relic state the site shows, or {} when the tile has none (relicVersion 1 on land only).
static func relic_of(state: Dictionary) -> Dictionary:
	var wonder: Variant = state.get("naturalWonder")
	if wonder is Dictionary and int(wonder.get("relicVersion", 0)) == 1:
		return wonder
	return {}


## relicRemainingUses == 0: an explicit zero is depleted, a missing counter is full.
static func depleted(wonder: Dictionary) -> bool:
	var entry: Variant = OrdersSalvage.RELICS.get(String(wonder.get("type", "")))
	if entry == null or int(entry[4]) <= 0:
		return false
	if int(wonder.get("relicVersion", 0)) != 1:
		return false
	var saved: Variant = wonder.get("remainingUses")
	return saved != null and floorf(float(saved)) <= 0.0


## Highest of the 16 corners round the tile (and its own surface): the foundation.
func foundation_y(x: int, y: int) -> float:
	var top := AmbientKit.ground(world, x + 0.5, y + 0.5)
	for dy in range(-1, 3):
		for dx in range(-1, 3):
			top = maxf(top, AmbientKit.ground(world, float(x + dx), float(y + dy)))
	return top


func _draw(index: int) -> void:
	var state: Dictionary = game.session.tiles.get(index, {})
	var wonder := relic_of(state)
	if wonder.is_empty() or world.terrain[index] != WorldData.TERRAIN_LAND:
		_remove(index)
		return
	_marks_dirty()
	var x := index % world.width
	var y := index / world.width
	var fogged := String(state.get("visibilityState", "")) == "FOG" or bool(state.get("fogged", false))
	var owner := String(state.get("ownerId", ""))
	var garrisoned := owner != "" and String(state.get("ownershipState", "")) == "SETTLED" and not fogged
	var is_depleted := depleted(wonder)
	var live := garrisoned and not is_depleted
	var now := game.session.now_ms()
	var hoist_at := -1.0
	if _owners.has(index) and _owners[index] != owner and owner != "":
		hoist_at = now
	_owners[index] = owner
	var site: Dictionary = _sites.get(index, {})
	if site.is_empty():
		site = _build_site(index, Vector3(x + 0.5, foundation_y(x, y), y + 0.5))
		_sites[index] = site
	elif hoist_at < 0.0:
		hoist_at = site["hoist_at"]
	site["hoist_at"] = hoist_at
	(site["lights"] as MeshInstance3D).set_surface_override_material(0, _live_material if live else _idle_material)
	if bool(site["live"]) != live:
		_live_count += 1 if live else -1
		site["live"] = live
	var flag := owner != ""
	for key: String in ["mast", "cloth"]:
		(site[key] as Node3D).visible = flag
	if flag:
		(site["cloth_mat"] as ShaderMaterial).set_shader_parameter("owner_color", AmbientKit.owner_color(game.session, owner))
		_place_flag(site, 1.0 if hoist_at < 0.0 else 0.02)
	(site["marker"] as Node3D).visible = is_depleted
	set_process(_live_count > 0 or hoist_at >= 0.0)


func _remove(index: int) -> void:
	_owners.erase(index)
	if not _sites.has(index):
		return
	_marks_dirty()
	if bool(_sites[index]["live"]):
		_live_count -= 1
	(_sites[index]["root"] as Node).queue_free()
	_sites.erase(index)


func _build_site(index: int, at: Vector3) -> Dictionary:
	var root := Node3D.new()
	root.position = at
	add_child(root)
	var core := Node3D.new()
	root.add_child(core)
	var lights: MeshInstance3D
	var surface := 0
	for part: Array in game.sites.library.parts("relic-core"):
		var mesh: Mesh = part[0]
		for k in mesh.get_surface_count():
			var node := MeshInstance3D.new()
			node.mesh = mesh
			node.transform = part[1]
			if surface < 5:
				node.set_surface_override_material(k, _core_materials[surface])
			else:
				lights = node
			core.add_child(node)
			surface += 1
	var pole := Node3D.new()
	pole.position = Vector3(0.10, 1.04, -0.09)
	root.add_child(pole)
	for part: Array in game.sites.library.parts("relic-flagpole"):
		var node := MeshInstance3D.new()
		node.mesh = part[0]
		node.transform = part[1]
		pole.add_child(node)
	var cloth := MeshInstance3D.new()
	cloth.mesh = _cloth_mesh
	var cloth_mat := ShaderMaterial.new()
	cloth_mat.shader = CLOTH
	cloth_mat.set_shader_parameter("wind", Vector2(float(index % 9) * 0.19, 0.8))
	cloth.material_override = cloth_mat
	root.add_child(cloth)
	var marker := Sprite3D.new()
	marker.texture = _marker_texture
	marker.pixel_size = 0.48 / 96.0
	marker.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	marker.no_depth_test = true
	marker.shaded = false
	marker.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR
	marker.render_priority = 122
	marker.position = Vector3(0, 1.18, 0.30)
	root.add_child(marker)
	return {"root": root, "mast": pole, "cloth": cloth, "cloth_mat": cloth_mat, "lights": lights, "marker": marker, "hoist_at": -1.0, "live": false}


## The flag at `progress` of its hoist: mast and cloth grow up from the foot of the mast.
func _place_flag(site: Dictionary, progress: float) -> void:
	(site["mast"] as Node3D).scale = Vector3(1, progress, 1)
	var cloth := site["cloth"] as Node3D
	cloth.scale = Vector3(0.95, 0.95 * progress, 0.95)
	cloth.position = Vector3(0.10, 1.04 + (0.78 - 0.968 * 0.95) * progress, -0.09)


## BANNER_CLOTH grid (14 x 28 segments); the shader places every vertex from its uv.
func _build_cloth() -> ArrayMesh:
	var columns := 15
	var rows := 29
	var verts := PackedVector3Array()
	var uvs := PackedVector2Array()
	var normals := PackedVector3Array()
	for j in rows:
		for i in columns:
			var u := float(i) / 14.0
			var v := float(j) / 28.0
			uvs.append(Vector2(u, v))
			verts.append(Vector3((u - 0.5) * 0.3, 0.968 - (1.0 - v) * 0.56 * (1.0 - 0.16 * absf(2.0 * u - 1.0)), 0.022))
			normals.append(Vector3(0, 0, 1))
	var indices := PackedInt32Array()
	for j in 28:
		for i in 14:
			var a := j * columns + i
			indices.append_array([a, a + 1, a + columns + 1, a, a + columns + 1, a + columns])
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	arrays[Mesh.ARRAY_INDEX] = indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	mesh.custom_aabb = AABB(Vector3(-0.3, 0.3, -0.1), Vector3(0.6, 0.8, 0.3))
	return mesh


## The web's 96 x 92 "Depleted" canvas, painted once.
class Plate extends Control:
	func _draw() -> void:
		draw_rect(Rect2(12, 14, 64, 36), Color("#202521"))
		draw_rect(Rect2(12, 14, 64, 36), Color("#ead9ad"), false, 5.0)
		draw_rect(Rect2(78, 25, 8, 14), Color("#ead9ad"))
		draw_line(Vector2(9, 57), Vector2(79, 7), Color("#e6ac6e"), 5.0, true)
		var font: Font = ThemeDB.fallback_font
		var width := font.get_string_size("Depleted", HORIZONTAL_ALIGNMENT_LEFT, -1, 17).x
		draw_string(font, Vector2(48.0 - width * 0.5, 83.0), "Depleted", HORIZONTAL_ALIGNMENT_LEFT, -1, 17, Color("#f2e8d3"))


func _build_marker() -> void:
	_marker_port = SubViewport.new()
	_marker_port.size = Vector2i(96, 92)
	_marker_port.transparent_bg = true
	_marker_port.render_target_update_mode = SubViewport.UPDATE_ONCE
	var plate := Plate.new()
	plate.size = Vector2(96, 92)
	_marker_port.add_child(plate)
	add_child(_marker_port)
	_marker_texture = _marker_port.get_texture()
