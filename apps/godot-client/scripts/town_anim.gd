class_name TownAnim
extends RefCounted
## M55: the web's town animation on the baked town models (tools/export-models.mts
## writes models/<town>.anim.bin: per surface the table of animA / animB rows;
## each vertex's UV.x is its row, 0 for a still vertex). The geometry is
## untouched; each surface gets the table as a texture and a shader that spins cogs, hoops, crystals and airships, flickers
## lamplight, blinks beacons and lets steam puffs rise (town_anim*.gdshader).
## Static meshes (growth effect, remembered towns) keep their plain materials.

const LIT := preload("res://shaders/town_anim.gdshader")
const GLOW := preload("res://shaders/town_anim_glow.gdshader")
static var _cache := {}


## The animated copy of one part of a town model (parts are the glb's
## surfaces, in order; `index` is the part's position); the plain mesh when
## there is no sidecar record for it.
static func mesh(model: String, plain: Mesh, index: int) -> Mesh:
	if "--no-town-anim" in OS.get_cmdline_user_args():  # test flag: the static meshes, as a control
		return plain
	var key := "%s#%d" % [model, index]
	if _cache.has(key):
		return _cache[key]
	var out := _build(model, plain, index)
	_cache[key] = out
	return out


## model -> Array per surface: the row table as a float texture (null: none).
static var _records := {}


static func _surfaces(model: String) -> Array:
	if _records.has(model):
		return _records[model]
	var found: Array = []
	var path := "res://models/%s.anim.bin" % model
	if FileAccess.file_exists(path):
		var floats := FileAccess.get_file_as_bytes(path).to_float32_array()
		var at := 1
		for _surface in int(floats[0]) if not floats.is_empty() else 0:
			var rows := int(floats[at])
			at += 1
			if rows == 0:
				found.append(null)
				continue
			# Texel 2i is row i's animA, texel 2i + 1 its animB.
			var image := Image.create_from_data(rows * 2, 1, false, Image.FORMAT_RGBAF, floats.slice(at, at + rows * 8).to_byte_array())
			found.append(ImageTexture.create_from_image(image))
			at += rows * 8
	_records[model] = found
	return found


static func _build(model: String, plain: Mesh, index: int) -> Mesh:
	var records := _surfaces(model)
	if index >= records.size() or records[index] == null or plain.get_surface_count() != 1:
		return plain
	# The same mesh; each vertex's UV.x is its animation row (0: still).
	var out := ArrayMesh.new()
	out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, plain.surface_get_arrays(0))
	var material := _material(plain.surface_get_material(0) as BaseMaterial3D)
	if material != null:
		material.set_shader_parameter("table", records[index])
	out.surface_set_material(0, material)
	return out


## Which web material a baked surface is (body, metal, glass, glow, halo,
## steam, plinth), read from the exporter's stand-in, as a shader material.
static func _material(source: BaseMaterial3D) -> Material:
	var made := ShaderMaterial.new()
	if source == null:
		return null
	if source.shading_mode == BaseMaterial3D.SHADING_MODE_UNSHADED:
		made.shader = GLOW
		made.set_shader_parameter("opacity", source.albedo_color.a)
		if source.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED:
			made.render_priority = 1
		return made
	made.shader = LIT
	made.set_shader_parameter("rough", source.roughness)
	made.set_shader_parameter("metal", source.metallic)
	if source.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED:
		made.set_shader_parameter("steam", true)
		made.set_shader_parameter("steam_opacity", source.albedo_color.a)
	return made
