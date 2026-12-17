// Floating map badge (client-map-3d-unfed-badge-overlay.ts and
// client-map-3d-observatory-cooldown-badge-overlay.ts): a square card tilted
// back 0.5 rad, bobbing 0.07 on a 2.4 s sine, each instance a little out of
// phase with the one before. Unlit, drawn over the scene's depth.
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled, shadows_disabled;

uniform sampler2D badge : source_color, filter_linear_mipmap;
const float TILT_X = -0.5;
const float BOB_AMPLITUDE = 0.07;
const float BOB_PERIOD_MS = 2400.0;
const float PHASE_PER_INSTANCE = 3.14159265 * 0.37;

void vertex() {
	vec3 v = VERTEX;
	v = vec3(v.x, v.y * cos(TILT_X) - v.z * sin(TILT_X), v.y * sin(TILT_X) + v.z * cos(TILT_X));
	float phase = mod(TIME * 1000.0, BOB_PERIOD_MS) / BOB_PERIOD_MS * 6.283185307 + float(INSTANCE_ID) * PHASE_PER_INSTANCE;
	v.y += sin(phase) * BOB_AMPLITUDE;
	VERTEX = v;
}

void fragment() {
	vec4 texel = texture(badge, UV);
	ALBEDO = texel.rgb;
	ALPHA = texel.a;
}
