class_name FxwMarks
extends RefCounted
## What the fxw_* map effects share beyond FxKit (fx_kit.gd, whose parts,
## meshes and recipes they use): a tile's ground point on the camera's side of
## the wrapped world, and an unlit material for MultiMesh batches coloured per
## instance (FxKit's parts colour per node).

static var _materials := {}


## A tile's surface point (the web's aetherBridgeTileSurfaceY + MARKER_RISE), nearest the camera.
static func ground(game: LiveGame, index: int, lift := 0.012) -> Vector3:
	var x := index % game.world.width + 0.5
	var z := index / game.world.width + 0.5
	return WorldWrap.near(Vector3(x, height(game, x, z) + lift, z))


## Ground height at a world point (tiles), never below sea level.
static func height(game: LiveGame, x: float, z: float) -> float:
	return maxf(game.world.height_at(x, z), 0.0)


## The world point of a tile's surface (not moved to the camera's copy): FxKit.play() wants this.
static func anchor(game: LiveGame, index: int, lift := 0.012) -> Vector3:
	var x := index % game.world.width + 0.5
	var z := index / game.world.width + 0.5
	return Vector3(x, height(game, x, z) + lift, z)


## Unlit, additive (MeshBasicMaterial + AdditiveBlending), colour from the
## instance colour; `over_all` turns the depth test off like the web's flash overlays.
static func additive_material(over_all := false) -> StandardMaterial3D:
	var key := "add:%s" % over_all
	if _materials.has(key):
		return _materials[key]
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	material.vertex_color_use_as_albedo = true
	material.vertex_color_is_srgb = true
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	material.no_depth_test = over_all
	material.disable_receive_shadows = true
	material.render_priority = 4
	_materials[key] = material
	return material
