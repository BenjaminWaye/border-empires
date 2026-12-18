class_name ScoutDroneLook
extends RefCounted
## Materials and glow textures for the Sentinel, ported from
## client-map-3d-scout-drone-materials.ts, -textures.ts and -rim-light.ts:
## dark grey satin paint with baked occlusion and a faint cool fresnel rim,
## darker inset paint and graphite, dark clear-coated eye glass, an emissive
## cyan pupil and LED slots, a catch-light, dark rotor blades and the soft
## radial textures for the light halos, rotor blur and trails. Textures are
## drawn once and shared.

const CYAN := Color("4fd8ff")
const PAINT_SHADER := """
shader_type spatial;
uniform vec4 albedo : source_color = vec4(0.29, 0.31, 0.333, 1.0);
uniform vec3 rim_color = vec3(0.0);
void fragment() {
	ALBEDO = albedo.rgb * COLOR.rgb;
	METALLIC = 0.08;
	ROUGHNESS = 0.52;
	float facing = 1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0);
	float upper = smoothstep(-0.2, 0.7, NORMAL.y);
	EMISSION = rim_color * pow(facing, 3.0) * upper;
}
"""

static var _textures := {}


static func standard(color: Color, metal: float, rough: float, glow := 0.0, glow_color := Color.BLACK, double := false) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.metallic = metal
	mat.roughness = rough
	if glow > 0.0:
		mat.emission_enabled = true
		mat.emission = glow_color
		mat.emission_energy_multiplier = glow
	if double:
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	return mat


static func unshaded(color: Color, texture: Texture2D = null, additive := false) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = color
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	if texture != null:
		mat.albedo_texture = texture
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	if additive:
		mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	return mat


## A camera-facing additive halo of `texture` tinted `color`, keeping its node scale.
static func halo(color: Color, texture: Texture2D) -> StandardMaterial3D:
	var mat := unshaded(color, texture, true)
	mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	mat.billboard_keep_scale = true
	mat.disable_receive_shadows = true
	return mat


## {paint, inset, graphite, eye_glass, pupil, front_slots, pod_slots, catch_light, blades}.
static func materials() -> Dictionary:
	var paint := ShaderMaterial.new()
	var shader := Shader.new()
	shader.code = PAINT_SHADER
	paint.shader = shader
	paint.set_shader_parameter("albedo", Color("4a4f55"))
	var rim := Color("9fc4ff").srgb_to_linear()
	paint.set_shader_parameter("rim_color", Vector3(rim.r, rim.g, rim.b) * 0.32)
	var eye_glass := standard(Color("07090c"), 0.1, 0.12, 0.0, Color.BLACK, true)
	eye_glass.clearcoat_enabled = true
	eye_glass.clearcoat = 1.0
	eye_glass.clearcoat_roughness = 0.08
	var blades := standard(Color("1a1d21"), 0.15, 0.62, 0.0, Color.BLACK, true)
	blades.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_DEPTH_PRE_PASS
	return {
		"paint": paint,
		"inset": standard(Color("3a3e43"), 0.08, 0.6),
		"graphite": standard(Color("24282d"), 0.3, 0.55),
		"eye_glass": eye_glass,
		"pupil": standard(Color("041a22"), 0.0, 0.2, 2.6, CYAN, true),
		"front_slots": standard(Color("021015"), 0.0, 0.3, 1.8, CYAN),
		"pod_slots": standard(Color("021015"), 0.0, 0.3, 1.8, CYAN),
		"catch_light": unshaded(Color("e8fbff")),
		"blades": blades,
	}


## A rotor's own blur-disc material (each fades on its own).
static func disc() -> StandardMaterial3D:
	var mat := unshaded(Color(Color("8e9ba5"), 0.0), texture("blur"))
	return mat


## "glow" (soft round light), "point" (sharp strobe point) or "blur" (rotor disc).
static func texture(kind: String) -> Texture2D:
	if _textures.has(kind):
		return _textures[kind]
	var stops: Array = {
		"glow": [[0.0, 1.0], [0.18, 0.85], [0.45, 0.25], [1.0, 0.0]],
		"point": [[0.0, 1.0], [0.08, 1.0], [0.2, 0.35], [0.5, 0.06], [1.0, 0.0]],
		"blur": [[0.0, 0.0], [0.2, 0.2], [0.5, 0.22], [0.85, 0.1], [1.0, 0.0]],
	}[kind]
	var size := 128 if kind == "blur" else 64
	var image := Image.create(size, size, false, Image.FORMAT_RGBA8)
	var half := size / 2.0
	for y in size:
		for x in size:
			var r := Vector2(x + 0.5 - half, y + 0.5 - half).length() / half
			var a := 0.0
			if kind == "blur":
				# The blur gradient starts at 5% of the size; a faint tip-path ring at 0.95.
				var t := clampf((r * half - size * 0.05) / (half - size * 0.05), 0.0, 1.0)
				a = _ramp(stops, t) if r <= 1.0 else 0.0
				var ring := clampf(1.0 - absf(r - 0.95) * half / (size * 0.006), 0.0, 1.0)
				a = a + (1.0 - a) * 0.35 * ring
			else:
				a = _ramp(stops, r)
			image.set_pixel(x, y, Color(1, 1, 1, a))
	var tex := ImageTexture.create_from_image(image)
	_textures[kind] = tex
	return tex


static func _ramp(stops: Array, t: float) -> float:
	if t >= 1.0:
		return float(stops[-1][1])
	for i in range(1, stops.size()):
		if t <= float(stops[i][0]):
			var a: Array = stops[i - 1]
			var b: Array = stops[i]
			return lerpf(float(a[1]), float(b[1]), (t - float(a[0])) / (float(b[0]) - float(a[0])))
	return 0.0
