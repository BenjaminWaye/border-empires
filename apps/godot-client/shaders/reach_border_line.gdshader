shader_type spatial;
render_mode blend_add, unshaded, depth_draw_never, cull_disabled, shadows_disabled;
// Aether Survey Line chord (web: client-map-3d-aether-survey-line-segments.ts).
// One unit cylinder per piece; the instance colour carries the owner tint and
// base opacity, INSTANCE_CUSTOM.x = 1 marks the viewer's own border, which
// breathes (client-reach-border-emphasis.ts ownReachPulse: 2.4 s, 0.72..1).

varying float v_own;

void vertex() {
	v_own = INSTANCE_CUSTOM.x;
}

void fragment() {
	float pulse = v_own > 0.5 ? 0.72 + 0.28 * (0.5 + 0.5 * sin(TIME * TAU / 2.4)) : 1.0;
	ALBEDO = COLOR.rgb;
	ALPHA = COLOR.a * pulse;
}
