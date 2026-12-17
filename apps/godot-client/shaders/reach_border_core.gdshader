shader_type spatial;
render_mode blend_add, unshaded, depth_draw_never, cull_back, shadows_disabled;
// Survey pylon glow point (web: client-map-3d-aether-survey-line.ts core):
// owner-tinted, pulsing sin(ms / 2000 + phase), opacity (0.6 + 0.15 pulse),
// scale 1 + 0.1 pulse. INSTANCE_CUSTOM.x = phase, .y = laser x emphasis opacity.

uniform float ring_height = 0.0;
varying float v_alpha;

void vertex() {
	float pulse = sin(TIME * 0.5 + INSTANCE_CUSTOM.x) * 0.5 + 0.5;
	vec3 centre = vec3(0.0, ring_height, 0.0);
	VERTEX = centre + (VERTEX - centre) * (1.0 + pulse * 0.1);
	v_alpha = (0.6 + pulse * 0.15) * INSTANCE_CUSTOM.y;
}

void fragment() {
	ALBEDO = COLOR.rgb;
	ALPHA = v_alpha;
}
