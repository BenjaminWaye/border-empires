class_name CombatMapInsignia
extends Node3D
## The Insurgent mark (client-insurgent-insignia.ts,
## client-map-3d-insurgent-insignia-overlay.ts): a faint raised fist laid
## flat on every Insurgent FRONTIER tile, one MultiMesh of textured planes
## 0.56 of a tile across, static (no bob or spin). Camps show their patrolling
## soldiers instead (InsurgentPatrols). The sprite is painted once from the
## web's own path data: the silhouette filled, the cut lines taken out, then
## tinted rgba(40, 44, 50, 0.42).

const TILE_FRACTION := 0.56
const LIFT := 0.012
const SPRITE_PX := 128
const MARK_FRACTION := 0.9
const MARK_COLOR := Color(40.0 / 255.0, 44.0 / 255.0, 50.0 / 255.0, 0.42)
## Rebuild when the camera has moved this far (the instances sit at the copy nearest it).
const REFOCUS_TILES := 24.0
## FIST_SILHOUETTE_PATH / FIST_CUTS_PATH, in a 100-unit box centred on the origin.
const SILHOUETTE := "M-28 -20Q-29 -40 -19 -40Q-13 -41 -11 -36Q-9 -44 1 -43Q8 -42 9 -36Q12 -42 19 -40Q25 -38 25 -31Q31 -33 32 -25Q33 -6 25 8L18 16L21 50L-19 50L-16 16Q-31 8 -32 -6Q-33 -16 -28 -20Z"
const CUTS := "M-11 -35L-10 -20M9 -35L8 -20M25 -30L24 -18M-29 -14Q-12 -22 6 -16Q11 -14 9 -9M-27 -2Q-10 -4 9 -9M-14 17Q2 20 17 17"

var dirty := true
var layer: CombatMapLayer
var _mesh := MultiMeshInstance3D.new()
var _focus := Vector3(INF, 0, INF)
var _clock := 0.0


func setup(owner_layer: CombatMapLayer) -> void:
	layer = owner_layer
	var plane := PlaneMesh.new()
	plane.size = Vector2(TILE_FRACTION, TILE_FRACTION)
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	material.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	material.albedo_texture = sprite()
	plane.material = material
	_mesh.multimesh = MultiMesh.new()
	_mesh.multimesh.transform_format = MultiMesh.TRANSFORM_3D
	_mesh.multimesh.mesh = plane
	_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_mesh)


## paintInsurgentMark: fill, cut the lines out, tint to the one colour.
static func sprite() -> ImageTexture:
	var unit := SPRITE_PX * MARK_FRACTION / 100.0
	var frame := "<svg xmlns='http://www.w3.org/2000/svg' width='%d' height='%d'><g transform='translate(%d %d) scale(%f)'>%s</g></svg>"
	var fill := Image.new()
	fill.load_svg_from_string(frame % [SPRITE_PX, SPRITE_PX, SPRITE_PX / 2, SPRITE_PX / 2, unit, "<path d='%s' fill='#000'/>" % SILHOUETTE])
	var cuts := Image.new()
	var cut_width := maxf(3.2, 3.0 / unit)
	cuts.load_svg_from_string(frame % [SPRITE_PX, SPRITE_PX, SPRITE_PX / 2, SPRITE_PX / 2, unit, "<path d='%s' fill='none' stroke='#000' stroke-width='%f' stroke-linecap='round'/>" % [CUTS, cut_width]])
	fill.convert(Image.FORMAT_RGBA8)
	cuts.convert(Image.FORMAT_RGBA8)
	var out := Image.create(SPRITE_PX, SPRITE_PX, false, Image.FORMAT_RGBA8)
	for y in SPRITE_PX:
		for x in SPRITE_PX:
			var a := fill.get_pixel(x, y).a * (1.0 - cuts.get_pixel(x, y).a)
			out.set_pixel(x, y, Color(MARK_COLOR, MARK_COLOR.a * a))
	out.generate_mipmaps()
	return ImageTexture.create_from_image(out)


func _process(delta: float) -> void:
	_clock += delta
	if _clock < 0.5:
		return
	_clock = 0.0
	var focus := layer.focus()
	if not dirty and Vector2(focus.x - _focus.x, focus.z - _focus.z).length() < REFOCUS_TILES:
		return
	dirty = false
	_focus = focus
	var tiles: Array = layer.insurgent_frontier.keys()
	var multimesh := _mesh.multimesh
	multimesh.instance_count = tiles.size()
	for i in tiles.size():
		multimesh.set_instance_transform(i, Transform3D(Basis.IDENTITY, layer.ground(tiles[i], LIFT)))
