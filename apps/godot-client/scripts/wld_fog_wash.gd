class_name WldFogWash
extends Node
## Remembered land (M71): tiles the server marks visibilityState FOG keep
## their last-seen buildings (LiveGame/Sites draw the stored state, which
## never animates while fogged) and get the web's slate wash
## (client-map-3d-fogged-mist/client-map-3d-fog-overlays.ts). The wash is a
## world-sized mask read by terrain_fog.gdshaderinc; it changes only for the
## tiles a delta touched.

var game: LiveGame
var world: WorldData
var _image: Image
var _texture: ImageTexture
var _bound := false
var _clock := 0.0


static func attach(live_game: LiveGame) -> WldFogWash:
	var node := WldFogWash.new()
	node.name = "WldFogWash"
	node.game = live_game
	node.world = live_game.world
	node.set_process(false)
	live_game.add_child(node)
	live_game.session.tiles_changed.connect(node._on_tiles_changed)
	return node


func _on_tiles_changed(indices: PackedInt32Array) -> void:
	var dirty := false
	for index in indices:
		if index < 0:
			continue
		var state: Dictionary = game.session.tiles.get(index, {})
		var fogged := String(state.get("visibilityState", "")) == "FOG" and world.terrain[index] != WorldData.TERRAIN_SEA and world.terrain[index] != WorldData.TERRAIN_COASTAL_SEA
		if _image == null:
			if not fogged:
				continue
			_image = Image.create_empty(world.width, world.height, false, Image.FORMAT_R8)
		var x := index % world.width
		var y := index / world.width
		var value := 1.0 if fogged else 0.0
		if _image.get_pixel(x, y).r != value:
			_image.set_pixel(x, y, Color(value, 0, 0))
			dirty = true
	if not dirty:
		return
	if _texture == null:
		_texture = ImageTexture.create_from_image(_image)
	else:
		_texture.update(_image)
	if not _bound:
		_bound = true
		_bind()
		set_process(true)


## Re-bind every few seconds while fog exists: rocks and trees stream in later.
func _process(delta: float) -> void:
	_clock += delta
	if _clock > 3.0:
		_clock = 0.0
		_bind()


func _ready() -> void:
	set_process(false)  # entering the tree switches _process on; nothing to bind until fog exists


func _bind() -> void:
	if _texture == null:
		return
	for material in _materials():
		if material.get_shader_parameter("fogged_tex") != _texture:
			material.set_shader_parameter("fogged_tex", _texture)
			material.set_shader_parameter("fogged_enabled", 1.0)
			material.set_shader_parameter("fogged_world", Vector2(world.width, world.height))


## The ground, water, tree and rock materials that read the fogged mask
## (terrain_fog.gdshaderinc, leaf_tree / rock_model / rock_massif shaders).
func _materials() -> Array[ShaderMaterial]:
	var found: Array[ShaderMaterial] = []
	_collect(game.host, found)
	return found


func _collect(node: Node, found: Array[ShaderMaterial]) -> void:
	if node is GeometryInstance3D:
		var instance := node as GeometryInstance3D
		_take(instance.material_override, found)
		var mesh: Mesh = null
		if node is MeshInstance3D:
			mesh = (node as MeshInstance3D).mesh
		elif node is MultiMeshInstance3D and (node as MultiMeshInstance3D).multimesh != null:
			mesh = (node as MultiMeshInstance3D).multimesh.mesh
		if mesh != null:
			for surface in mesh.get_surface_count():
				_take(mesh.surface_get_material(surface), found)
	for child in node.get_children():
		_collect(child, found)


func _take(material: Material, found: Array[ShaderMaterial]) -> void:
	if not (material is ShaderMaterial) or found.has(material):
		return
	for uniform: Dictionary in (material as ShaderMaterial).shader.get_shader_uniform_list():
		if uniform["name"] == "fogged_tex":
			found.append(material)
			return
