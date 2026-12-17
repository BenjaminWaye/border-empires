class_name CardShadow
extends ColorRect
## One CSS box-shadow (offset, blur, spread, colour) round a rounded box,
## drawn by a shader as the browser does: a Gaussian of sigma blur / 2 over
## the box's rounded outline. Placed with `fit` round the box it belongs to,
## in the box's parent's coordinates (or, with show_behind_parent, as a child
## of the box itself at its origin). Also the cards' backdrop blur
## (`backdrop_blur`): backdrop-filter: blur(4px) of what is under the card.

const SHADOW := """
shader_type canvas_item;
uniform vec2 rect_size;
uniform vec2 box_origin;
uniform vec2 box_size;
uniform float radius;
uniform float sigma;
uniform float spread;
uniform vec4 tint : source_color;

float rounded(vec2 p, vec2 half_size, float r) {
	vec2 q = abs(p) - half_size + r;
	return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float erf_approx(float x) {
	float s = sign(x);
	x = abs(x);
	float t = 1.0 / (1.0 + 0.3275911 * x);
	float y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x);
	return s * y;
}

void fragment() {
	vec2 p = UV * rect_size - box_origin - box_size * 0.5;
	vec2 half_size = max(box_size * 0.5 + spread, vec2(0.0));
	float d = rounded(p, half_size, clamp(radius + spread, 0.0, min(half_size.x, half_size.y)));
	float a = sigma <= 0.0 ? clamp(0.5 - d, 0.0, 1.0) : 0.5 - 0.5 * erf_approx(d / (sigma * 1.41421356));
	COLOR = vec4(tint.rgb, tint.a * a);
}
"""

const BLUR := """
shader_type canvas_item;
uniform sampler2D screen : hint_screen_texture, filter_linear_mipmap;
uniform float sigma = 4.0;
uniform float fade = 1.0;

void fragment() {
	vec3 sum = vec3(0.0);
	float total = 0.0;
	for (int x = -4; x <= 4; x++) {
		for (int y = -4; y <= 4; y++) {
			vec2 o = vec2(float(x), float(y)) * 2.0;
			float w = exp(-dot(o, o) / (2.0 * sigma * sigma));
			sum += textureLod(screen, SCREEN_UV + o * SCREEN_PIXEL_SIZE, 1.0).rgb * w;
			total += w;
		}
	}
	COLOR = vec4(sum / total, fade);
}
"""

static var _shadow_shader: Shader
static var _blur_shader: Shader

var blur := 0.0
var spread := 0.0
var offset := Vector2.ZERO
var radius := 0.0
var tint := Color.BLACK


## box-shadow: <offset.x> <offset.y> <blur> <spread> <tint>, on a box of `radius`.
static func make(shadow_tint: Color, shadow_blur: float, shadow_spread := 0.0, shadow_offset := Vector2.ZERO, box_radius := 0.0) -> CardShadow:
	if _shadow_shader == null:
		_shadow_shader = Shader.new()
		_shadow_shader.code = SHADOW
	var node := CardShadow.new()
	node.tint = shadow_tint
	node.blur = shadow_blur
	node.spread = shadow_spread
	node.offset = shadow_offset
	node.radius = box_radius
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	node.material = ShaderMaterial.new()
	node.material.shader = _shadow_shader
	return node


## backdrop-filter: blur(<px>) of everything drawn under this rect.
static func backdrop_blur(px: float) -> ColorRect:
	if _blur_shader == null:
		_blur_shader = Shader.new()
		_blur_shader.code = BLUR
	var node := ColorRect.new()
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	node.material = ShaderMaterial.new()
	node.material.shader = _blur_shader
	(node.material as ShaderMaterial).set_shader_parameter("sigma", px)  # filter blur(r): a Gaussian of deviation r
	return node


## Covers the shadow's reach round `box` (in this node's parent's space).
func fit(box: Rect2) -> void:
	var reach := blur * 1.5 + absf(spread) + 2.0
	var area := Rect2(box.position + offset, box.size).grow(reach)
	position = area.position
	size = area.size
	var shader := material as ShaderMaterial
	shader.set_shader_parameter("rect_size", area.size)
	shader.set_shader_parameter("box_origin", box.position + offset - area.position)
	shader.set_shader_parameter("box_size", box.size)
	shader.set_shader_parameter("radius", radius)
	shader.set_shader_parameter("sigma", blur * 0.5)
	shader.set_shader_parameter("spread", spread)
	shader.set_shader_parameter("tint", tint)
