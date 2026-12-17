// Border-contact dust (client-map-3d-border-dust-fx.ts): every point is one
// mote drifting slowly back and forth along its seam with a small wander off
// the line, its own phase so the seam never pulses as one. Additive.
// VERTEX = seam start, UV = seam end (x, z), UV2 = (seam end y, phase);
// COLOR = the owner colour this mote carries (already linear).
shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled;

uniform float opacity = 0.55;
uniform float point_px = 1.5;
const float DRIFT_PERIOD_MS = 9000.0;
const float BOB_AMPLITUDE = 0.05;
const float BOB_PERIOD_MS = 3400.0;

void vertex() {
	float now_ms = TIME * 1000.0;
	float phase = UV2.y;
	float drift = (sin(now_ms / DRIFT_PERIOD_MS * 6.283185307 + phase) + 1.0) * 0.5;
	vec3 seam_end = vec3(UV.x, UV2.x, UV.y);
	vec3 at = mix(VERTEX, seam_end, drift);
	float bob = sin(now_ms / BOB_PERIOD_MS + phase * 3.1) * BOB_AMPLITUDE;
	float wobble = cos(now_ms / (BOB_PERIOD_MS * 0.7) + phase * 5.7) * BOB_AMPLITUDE;
	VERTEX = at + vec3(wobble, bob, 0.0);
	POINT_SIZE = point_px;
}

void fragment() {
	ALBEDO = COLOR.rgb;
	ALPHA = opacity;
}
