class_name GalaxyPaint
extends RefCounted
## CSS looks a flat StyleBox cannot draw, for the galaxy screens: a rounded box
## with a top-to-bottom gradient or a cover-fit picture, a solid or dashed
## border, an inset shade and a drop shadow (one canvas shader), and the web's
## "more to scroll" fade (.sv-scroll-more) as a real alpha mask.

const CODE := "shader_type canvas_item;
uniform vec2 size = vec2(100.0);
uniform float radius = 8.0;
uniform vec4 top : source_color = vec4(1.0);
uniform vec4 mid : source_color = vec4(1.0);
uniform vec4 bottom : source_color = vec4(1.0);
uniform float mid_at = 0.5;
uniform float border = 0.0;
uniform vec4 border_color : source_color = vec4(0.0);
uniform float dash = 0.0;
uniform sampler2D picture : filter_linear;
uniform float picture_aspect = 0.0;
uniform float inset = 0.0;
uniform vec4 inset_color : source_color = vec4(0.0);
uniform float shadow_blur = 0.0;
uniform float shadow_drop = 0.0;
uniform vec4 shadow_color : source_color = vec4(0.0);
varying vec2 at;
float box(vec2 p, vec2 half, float r) {
	vec2 q = abs(p) - half + vec2(r);
	return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
}
void vertex() { at = VERTEX; }
void fragment() {
	// Only the white backing quad is repainted; a button's text keeps its own colour.
	if (min(min(COLOR.r, COLOR.g), COLOR.b) > 0.99) {
		vec2 half = size * 0.5;
		float d = box(at - half, half, radius);
		float t = clamp(at.y / size.y, 0.0, 1.0);
		vec4 fill = t < mid_at ? mix(top, mid, t / max(mid_at, 0.0001)) : mix(mid, bottom, (t - mid_at) / max(1.0 - mid_at, 0.0001));
		if (picture_aspect > 0.0) {
			vec2 uv = at / size - vec2(0.5);
			float own = size.x / size.y;
			if (own > picture_aspect) { uv.y *= picture_aspect / own; } else { uv.x *= own / picture_aspect; }
			fill = texture(picture, uv + vec2(0.5));
		}
		if (inset > 0.0) {
			float shade = 1.0 - smoothstep(0.0, inset, -d);
			fill.rgb = mix(fill.rgb, inset_color.rgb, inset_color.a * shade * shade);
		}
		if (border > 0.0 && -d < border) {
			float on = 1.0;
			if (dash > 0.0) {
				vec2 edge = min(at, size - at);
				float along = edge.y < edge.x ? at.x : at.y;
				on = step(mod(along, dash * 1.6), dash);
			}
			fill = mix(fill, vec4(border_color.rgb, 1.0), border_color.a * on);
		}
		float inside = 1.0 - smoothstep(-0.5, 0.5, d);
		float cast = 0.0;
		if (shadow_blur > 0.0) {
			float sd = box(at - half - vec2(0.0, shadow_drop), half, radius);
			cast = shadow_color.a * (1.0 - smoothstep(-shadow_blur * 0.5, shadow_blur * 0.5, sd));
		}
		COLOR = mix(vec4(shadow_color.rgb, cast), fill, inside);
	}
}
"

static var _shader: Shader


## Paints `node` (a PanelContainer or a Button) with `look` and returns the
## plain box that carries its padding. look: radius, top, mid, bottom, mid_at,
## border, border_color, dash, picture (Texture2D), inset, inset_color,
## shadow_blur, shadow_drop, shadow_color, pad_x, pad_y.
static func box(node: Control, look: Dictionary) -> StyleBoxFlat:
	if _shader == null:
		_shader = Shader.new()
		_shader.code = CODE
	var material := ShaderMaterial.new()
	material.shader = _shader
	node.material = material
	restyle(node, look)
	var style := StyleBoxFlat.new()
	style.bg_color = Color.WHITE
	style.content_margin_left = float(look.get("pad_x", 0))
	style.content_margin_right = float(look.get("pad_x", 0))
	style.content_margin_top = float(look.get("pad_y", 0))
	style.content_margin_bottom = float(look.get("pad_y", 0))
	var reach := float(look.get("shadow_blur", 0.0)) * 0.5
	if reach > 0.0:
		style.set_expand_margin_all(reach)
		style.expand_margin_bottom = reach + float(look.get("shadow_drop", 0.0))
	var fit := func() -> void: material.set_shader_parameter("size", node.size)
	node.resized.connect(fit)
	fit.call()
	if node is Button:
		for state: String in ["normal", "hover", "pressed", "disabled", "focus"]:
			node.add_theme_stylebox_override(state, style)
	else:
		node.add_theme_stylebox_override("panel", style)
	return style


## Changes the paint of a node already set up by box() (a hover, say).
static func restyle(node: Control, look: Dictionary) -> void:
	var material := node.material as ShaderMaterial
	var top: Color = look.get("top", Color.WHITE)
	var bottom: Color = look.get("bottom", top)
	material.set_shader_parameter("top", top)
	material.set_shader_parameter("bottom", bottom)
	material.set_shader_parameter("mid", look.get("mid", top.lerp(bottom, 0.5)))
	material.set_shader_parameter("mid_at", float(look.get("mid_at", 0.5)))
	for key: String in ["radius", "border", "border_color", "dash", "inset", "inset_color", "shadow_blur", "shadow_drop", "shadow_color"]:
		if look.has(key):
			material.set_shader_parameter(key, look[key])
	if look.get("picture") is Texture2D:
		var picture: Texture2D = look["picture"]
		material.set_shader_parameter("picture", picture)
		material.set_shader_parameter("picture_aspect", float(picture.get_width()) / maxf(1.0, picture.get_height()))


## Wraps a scroll box so its last `pixels` fade out while there is more to
## scroll that way (syncScrollMore, 4px slack). Add the returned node where the
## scroll box would have gone.
static func fade(scroll: ScrollContainer, vertical: bool, pixels: float) -> PanelContainer:
	var ramp := Gradient.new()
	ramp.offsets = PackedFloat32Array([0.0, 1.0, 1.0])
	ramp.colors = PackedColorArray([Color.WHITE, Color.WHITE, Color.WHITE])
	var texture := GradientTexture2D.new()
	texture.gradient = ramp
	texture.fill_to = Vector2(0, 1) if vertical else Vector2(1, 0)
	texture.width = 4 if vertical else 512
	texture.height = 512 if vertical else 4
	var style := StyleBoxTexture.new()
	style.texture = texture
	var mask := PanelContainer.new()
	mask.add_theme_stylebox_override("panel", style)
	mask.clip_children = CanvasItem.CLIP_CHILDREN_ONLY
	mask.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mask.add_child(scroll)
	var bar: ScrollBar = scroll.get_v_scroll_bar() if vertical else scroll.get_h_scroll_bar()
	var sync := func() -> void:
		var length := scroll.size.y if vertical else scroll.size.x
		var more: bool = bar.value + bar.page < bar.max_value - 4.0
		ramp.set_offset(1, clampf(1.0 - pixels / maxf(1.0, length), 0.0, 1.0) if more else 1.0)
		ramp.set_color(2, Color(1, 1, 1, 0) if more else Color.WHITE)
	bar.value_changed.connect(func(_value: float) -> void: sync.call())
	bar.changed.connect(sync)
	scroll.resized.connect(sync)
	sync.call_deferred()
	return mask
