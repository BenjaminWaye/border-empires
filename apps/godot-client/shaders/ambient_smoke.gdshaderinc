// Rising smoke puffs (client-map-3d-village-fx.ts attachSmokeAnimation):
// each instance is one puff at its column's base; its age in the cycle is
// (clock + phase offset) mod cycle, so the whole column animates in the
// vertex shader and the CPU only writes positions when towns change.
// INSTANCE_CUSTOM: x = phase offset (ms), y = seed X, z = seed Z.

uniform vec3 tint : source_color = vec3(0.847, 0.827, 0.769);
uniform float opacity = 0.32;
uniform float cycle_ms = 8500.0;
uniform float rise = 1.7;
uniform float drift_x = 0.18;
uniform float drift_z = 0.12;
uniform float scale_base = 0.6;
uniform float scale_amp = 1.6;
uniform float fade_mul = 0.55;
uniform float fade_alpha_scale = 1.0;
uniform float fade_add = 0.18;

varying float fade;

void vertex() {
	float clock = mod(TIME * 1000.0, cycle_ms);
	float phase = mod(clock + INSTANCE_CUSTOM.x, cycle_ms) / cycle_ms;
	float drift = sin(phase * 6.283185307 + INSTANCE_CUSTOM.y) * drift_x * phase;
	float drift_z_now = cos(phase * 6.283185307 + INSTANCE_CUSTOM.z) * drift_z * phase;
	VERTEX = VERTEX * (scale_base + phase * scale_amp) + vec3(drift, phase * rise, drift_z_now);
	fade = fade_mul * (1.0 - phase * fade_alpha_scale) + fade_add;
}

void fragment() {
	// Additive (blend_add) or blended (blend_mix) by the including shader.
	ALBEDO = tint * fade;
	ALPHA = opacity;
}
