class_name Terrain
extends Node3D
## Height-displaced terrain. One flat grid mesh is shared by every chunk and the
## vertex shader lifts it from a per-tile height texture, so building the world
## costs two small images rather than a million CPU-built vertices.

const CHUNK_TILES := 16
## Vertices per tile edge and the camera distance each level of detail ends at.
# The two near levels divide the hills' 10 x 10 grid evenly, so a hill keeps its shape.
const LODS := [[10, 42.0], [5, 85.0], [2, 190.0], [1, 0.0]]
## The ground's fine meshes do not cast shadows themselves: up to this distance
## a coarse copy, drawn only into the shadow map, casts for them. The sun's
## shadow passes draw everything again, several times, so this is where the
## triangles go.
const SHADOW_SUBDIVISION := 2
const SHADOW_FINE_UNTIL := 190.0

const BIOME_COLORS := {
	0: Color(0.38, 0.58, 0.22), 1: Color(0.82, 0.7, 0.44), 2: Color(0.85, 0.77, 0.55),
	3: Color(0.58, 0.66, 0.6), 4: Color(0.62, 0.62, 0.3), 5: Color(0.17, 0.47, 0.2),
	6: Color(0.36, 0.48, 0.3), 7: Color(0.9, 0.93, 0.96), 8: Color(0.5, 0.66, 0.27),
	9: Color(0.43, 0.64, 0.24),
}
## Layer order must match the constants in terrain_realistic.gdshader.
const REALISTIC_LAYERS := ["grass", "sand", "rock", "snow", "forest"]
const FOREST_FLOOR := Color(0.24, 0.43, 0.18)
const FARM_COLOR := Color(0.83, 0.7, 0.28)
const ROCK_COLOR := Color(0.47, 0.45, 0.44)
const SEABED_COLOR := Color(0.72, 0.68, 0.5)

var world: WorldData
## Set before setup: photo-scanned ground materials instead of flat colours.
var realistic := false
## Set before setup: the Diorama look (terrain_diorama.gdshader).
var diorama := false
## Diorama only: the live game's stripes and edge glow instead of the key art's dashes.
var live_marks := false
var material: ShaderMaterial
var height_texture: ImageTexture
var _spread := {}
var color_texture: ImageTexture


func setup(world_data: WorldData, owner_texture: Texture2D) -> void:
	world = world_data
	height_texture = ImageTexture.create_from_image(_build_height_image())
	color_texture = ImageTexture.create_from_image(_build_color_image())
	material = ShaderMaterial.new()
	material.shader = load("res://shaders/terrain_realistic.gdshader" if realistic else "res://shaders/terrain.gdshader")
	if diorama:
		material.shader = load("res://shaders/terrain_diorama.gdshader")
		material.set_shader_parameter("rock_tex", _scan("rock_diff"))
		material.set_shader_parameter("rock_normal_tex", _scan("rock_nor"))
		material.set_shader_parameter("grass_tex", _scan("grass_diff"))
		material.set_shader_parameter("fog_noise_tex", _detail_noise())
		material.set_shader_parameter("diorama_relief", 1.0)
		material.set_shader_parameter("beach_tex", _scan("aerial_beach_01_diff"))
		material.set_shader_parameter("coast_tex", ImageTexture.create_from_image(Image.create_from_data(world.width, world.height, false, Image.FORMAT_RGF, world.coast.to_byte_array())))
		material.set_shader_parameter("shore_tex", ImageTexture.create_from_image(WorldShore.image(world)))
		material.set_shader_parameter("live_marks", 1.0 if live_marks else 0.0)
		material.set_shader_parameter("dash_marks", 0.0 if live_marks else 1.0)
		material.set_shader_parameter("hatch_pixel_ratio", maxf(1.0, DisplayServer.screen_get_scale()))
	if realistic:
		material.set_shader_parameter("albedo_layers", layer_array("diff"))
		material.set_shader_parameter("normal_layers", layer_array("nor"))
		material.set_shader_parameter("arm_layers", layer_array("arm"))
	material.set_shader_parameter("height_tex", height_texture)
	if not world.hill_flags.is_empty():
		material.set_shader_parameter("hill_tex", ImageTexture.create_from_image(Image.create_from_data(world.width, world.height, false, Image.FORMAT_R8, world.hill_flags)))
		_bake_hills.call_deferred()
	material.set_shader_parameter("color_tex", color_texture)
	material.set_shader_parameter("owner_tex", owner_texture)
	material.set_shader_parameter("mask_tex", ImageTexture.create_from_image(_build_mask_image()))
	material.set_shader_parameter("relief_tex", ImageTexture.create_from_image(world.relief_image))
	material.set_shader_parameter("smooth_tex", ImageTexture.create_from_image(world.smooth_image))
	material.set_shader_parameter("facet_tex", ImageTexture.create_from_image(world.facet_image))
	material.set_shader_parameter("range_tex", ImageTexture.create_from_image(world.range_image))
	material.set_shader_parameter("detail_normal_tex", noise_texture(FastNoiseLite.TYPE_SIMPLEX_SMOOTH, 0.03, true))
	material.set_shader_parameter("cell_tex", noise_texture(FastNoiseLite.TYPE_CELLULAR, 0.05, false))
	material.set_shader_parameter("detail_tex", _detail_noise())
	material.set_shader_parameter("world_size", Vector2(world.width, world.height))
	material.set_shader_parameter("selected_tile", Vector2(-10, -10))
	_build_chunks()


## Diorama ground: a third less saturated and slightly warm, toward olive.
## Draws every hill's height into a texture once (see hill_bake.gdshader);
## the ground is level where hills stand until it is ready, a frame or two in.
func _bake_hills() -> void:
	var viewport := SubViewport.new()
	viewport.size = Vector2i(world.width * 10, world.height * 10)
	viewport.render_target_update_mode = SubViewport.UPDATE_ONCE
	viewport.disable_3d = true
	var quad := ColorRect.new()
	quad.size = viewport.size
	var bake := ShaderMaterial.new()
	bake.shader = load("res://shaders/hill_bake.gdshader")
	bake.set_shader_parameter("hill_tex", material.get_shader_parameter("hill_tex"))
	bake.set_shader_parameter("world_size", Vector2(world.width, world.height))
	bake.set_shader_parameter("pad_count", mini(WorldHills.pads.size(), WorldHills.MAX_PADS))  # M59: AFC pads cut the hills
	if not WorldHills.pads.is_empty():
		var padded := WorldHills.pads.duplicate()
		padded.resize(WorldHills.MAX_PADS)
		bake.set_shader_parameter("pads", padded)
	quad.material = bake
	viewport.add_child(quad)
	add_child(viewport)
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var image := viewport.get_texture().get_image()
	image.convert(Image.FORMAT_R8)
	image.generate_mipmaps()
	material.set_shader_parameter("hill_height_tex", ImageTexture.create_from_image(image))
	viewport.queue_free()


func _process(_delta: float) -> void:
	var camera := get_viewport().get_camera_3d()
	if camera != null and material != null:
		material.set_shader_parameter("hill_view", camera.global_position)


func _diorama_tone(color: Color) -> Color:
	var grey := color.get_luminance()
	# Pale sand and tundra burn out to white under the brighter light.
	if grey > 0.6:
		color = color * (0.6 / grey) * Color(1.0, 0.95, 0.82)
		grey = color.get_luminance()
	# Meadow greens gather round the key art's fresh green.
	if color.g > color.r and color.g > color.b:
		return Color("8fc850").lerp(color, 0.1)
	return Color(lerpf(grey, color.r, 0.35) * 1.0, lerpf(grey, color.g, 0.35) * 0.97, lerpf(grey, color.b, 0.35) * 0.72)


func set_explored(texture: Texture2D) -> void:
	material.set_shader_parameter("explored_tex", texture)
	material.set_shader_parameter("fog_enabled", 1.0)


func _build_height_image() -> Image:
	# Red: tile heights. Green: the same with baked-rock tiles as plain land.
	var ground := world.heights if world.ground_heights.is_empty() else world.ground_heights
	var both := PackedFloat32Array()
	both.resize(world.heights.size() * 2)
	for i in world.heights.size():
		both[i * 2] = world.heights[i]
		both[i * 2 + 1] = ground[i]
	return Image.create_from_data(world.width, world.height, false, Image.FORMAT_RGF, both.to_byte_array())


func _build_color_image() -> Image:
	var bytes := PackedByteArray()
	bytes.resize(world.width * world.height * 3)
	for index in world.width * world.height:
		var x := index % world.width
		var y := index / world.width
		# In the Diorama look the sea bed is never seen; its tiles carry the
		# sand colour, so ground near the shore blends toward beach, not mud.
		var color := Color(0.85, 0.76, 0.56) if diorama else SEABED_COLOR
		match world.terrain[index]:
			WorldData.TERRAIN_LAND:
				color = BIOME_COLORS.get(world.biome[index], BIOME_COLORS[0])
				if diorama:
					color = _diorama_tone(color)
				if world.biome[index] == WorldData.BIOME_GRASS and world.shade[index] == 1:
					color = color.lightened(0.12)
				if diorama and world.town_set.has(index):
					color = Color(0.6, 0.5, 0.3)
				if world.is_forest(index):
					color = color.lerp(FOREST_FLOOR, 0.4 if diorama else 0.6)
				if world.resource[index] == 2 and not diorama:
					color = FARM_COLOR
				color = color.darkened(WorldData.hash01(x, y, 3) * 0.08)
			WorldData.TERRAIN_MOUNTAIN:
				color = ROCK_COLOR.lightened(WorldData.hash01(x, y, 5) * 0.1)
		bytes[index * 3] = int(color.r * 255.0)
		bytes[index * 3 + 1] = int(color.g * 255.0)
		bytes[index * 3 + 2] = int(color.b * 255.0)
	if diorama:
		# Sea tiles take the colour of the land beside them (two tiles out), so
		# ground near the shore keeps its own colour up to the sand instead of
		# blending toward a sea colour that is never seen.
		for step in 2:
			var filled := bytes.duplicate()
			var done := PackedByteArray()
			done.resize(world.width * world.height)
			for index in world.width * world.height:
				var t := world.terrain[index]
				if (t == WorldData.TERRAIN_LAND or t == WorldData.TERRAIN_MOUNTAIN) or _spread.has(index):
					continue
				var x := index % world.width
				var y := index / world.width
				var sum := Vector3.ZERO
				var count := 0
				for offset in Territory.NEIGHBORS:
					# The world wraps: the far edge is the neighbour past this one.
					var n := posmod(y + offset.y, world.height) * world.width + posmod(x + offset.x, world.width)
					if world.terrain[n] == WorldData.TERRAIN_LAND or _spread.has(n):
						sum += Vector3(bytes[n * 3], bytes[n * 3 + 1], bytes[n * 3 + 2])
						count += 1
				if count > 0:
					filled[index * 3] = int(sum.x / count)
					filled[index * 3 + 1] = int(sum.y / count)
					filled[index * 3 + 2] = int(sum.z / count)
					done[index] = 1
			for index in done.size():
				if done[index] == 1:
					_spread[index] = true
			bytes = filled
	return Image.create_from_data(world.width, world.height, false, Image.FORMAT_RGB8, bytes)


## Linear-filtered tile masks: r mountain, g snow biome, b sand biomes,
## a forest.
func _build_mask_image() -> Image:
	var bytes := PackedByteArray()
	bytes.resize(world.width * world.height * 4)
	for index in world.width * world.height:
		var land := world.terrain[index] == WorldData.TERRAIN_LAND
		bytes[index * 4] = 255 if world.terrain[index] == WorldData.TERRAIN_MOUNTAIN else 0
		bytes[index * 4 + 1] = 255 if land and world.biome[index] == 7 else 0
		bytes[index * 4 + 2] = 255 if land and world.biome[index] in [1, 2] else 0
		bytes[index * 4 + 3] = 255 if land and world.is_forest(index) else 0
	return Image.create_from_data(world.width, world.height, false, Image.FORMAT_RGBA8, bytes)


## One texture array layer per ground material, read straight from the JPEGs
## so mipmaps are generated whatever the import settings are.
static func layer_array(suffix: String) -> Texture2DArray:
	var images: Array[Image] = []
	for layer: String in REALISTIC_LAYERS:
		var image := _jpg("%s_%s" % [layer, suffix])
		image.convert(Image.FORMAT_RGB8)
		image.generate_mipmaps()
		images.append(image)
	var array := Texture2DArray.new()
	array.create_from_images(images)
	return array


static func _scan(name: String) -> ImageTexture:
	var image := _jpg(name)
	image.generate_mipmaps()
	return ImageTexture.create_from_image(image)


## The raw JPEG when running from the project folder; an exported build only
## carries the imported copy, so fall back to that.
static func _jpg(name: String) -> Image:
	var path := "res://realistic/textures/%s.jpg" % name
	var bytes := FileAccess.get_file_as_bytes(path)
	if bytes.is_empty():
		var image := (load(path) as Texture2D).get_image()
		if image.is_compressed():
			image.decompress()
		image.clear_mipmaps()
		return image
	var image := Image.new()
	image.load_jpg_from_buffer(bytes)
	return image


static func noise_texture(type: FastNoiseLite.NoiseType, frequency: float, as_normal: bool) -> NoiseTexture2D:
	var noise := FastNoiseLite.new()
	noise.noise_type = type
	noise.frequency = frequency
	noise.fractal_octaves = 4
	var texture := NoiseTexture2D.new()
	texture.width = 512
	texture.height = 512
	texture.seamless = true
	texture.generate_mipmaps = true
	texture.as_normal_map = as_normal
	texture.bump_strength = 5.0
	texture.noise = noise
	return texture


func _detail_noise() -> NoiseTexture2D:
	var noise := FastNoiseLite.new()
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.frequency = 0.02
	noise.fractal_octaves = 4
	var texture := NoiseTexture2D.new()
	texture.width = 256
	texture.height = 256
	texture.seamless = true
	texture.noise = noise
	return texture


func _grid_mesh(subdivision: int) -> ArrayMesh:
	var side := CHUNK_TILES * subdivision
	var vertices := PackedVector3Array()
	var indices := PackedInt32Array()
	for z in side + 1:
		for x in side + 1:
			vertices.append(Vector3(float(x) / subdivision, 0.0, float(z) / subdivision))
	for z in side:
		for x in side:
			var a := z * (side + 1) + x
			var b := a + side + 1
			indices.append_array([a, a + 1, b, a + 1, b + 1, b])
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_INDEX] = indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	mesh.surface_set_material(0, material)
	# The shader displaces vertices, so culling needs the lifted bounds.
	mesh.custom_aabb = AABB(Vector3(0, -1.5, 0), Vector3(CHUNK_TILES, 6.0, CHUNK_TILES))
	return mesh


func _build_chunks() -> void:
	var meshes: Array[ArrayMesh] = []
	for lod: Array in LODS:
		meshes.append(_grid_mesh(lod[0]))
	var shadow_mesh := _grid_mesh(SHADOW_SUBDIVISION)
	# The coarse shadow copy leaves the hills out (it never gets the baked hill
	# texture): sampled this coarsely they would stand proud of the real hills
	# and shade them in a lattice.
	var shadow_material: ShaderMaterial = material.duplicate()
	for cz in ceili(float(world.height) / CHUNK_TILES):
		for cx in ceili(float(world.width) / CHUNK_TILES):
			var begin := 0.0
			for level in LODS.size():
				var chunk := MeshInstance3D.new()
				chunk.mesh = meshes[level]
				chunk.position = Vector3(cx * CHUNK_TILES, 0, cz * CHUNK_TILES)
				chunk.visibility_range_begin = begin
				chunk.visibility_range_end = LODS[level][1]
				# No margins: with them, a block in the overlap keeps whichever
				# state it had, and after a camera jump neither level draws it.
				if level == LODS.size() - 1 or float(LODS[level][1]) <= SHADOW_FINE_UNTIL:
					chunk.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				add_child(chunk)
				begin = LODS[level][1]
			var caster := MeshInstance3D.new()
			caster.mesh = shadow_mesh
			caster.position = Vector3(cx * CHUNK_TILES, 0, cz * CHUNK_TILES)
			caster.visibility_range_end = SHADOW_FINE_UNTIL
			caster.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY
			caster.material_override = shadow_material
			add_child(caster)


func set_selected_tile(x: int, y: int) -> void:
	material.set_shader_parameter("selected_tile", Vector2(x, y))


func set_grid_strength(strength: float) -> void:
	material.set_shader_parameter("grid_strength", strength)


func set_overview(amount: float) -> void:
	material.set_shader_parameter("overview", amount)
