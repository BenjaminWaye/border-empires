shader_type spatial;
render_mode cull_back;
// Stylised sea and river surface. Colour follows the true depth of the
// seabed, the shallows are see-through, and foam is a crisp shoreline with
// thin wave lines travelling in.

#include "res://shaders/terrain_height.gdshaderinc"
#include "res://shaders/terrain_fog.gdshaderinc"

uniform sampler2D wave_normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D detail_tex : filter_linear_mipmap, repeat_enable;
uniform vec3 shallow_color : source_color = vec3(0.16, 0.6, 0.58);
uniform vec3 mid_color : source_color = vec3(0.05, 0.34, 0.47);
uniform vec3 deep_color : source_color = vec3(0.03, 0.16, 0.31);
uniform float river = 0.0;
// Strength of the travelling wave lines and of the surface ripples.
uniform float foam_lines = 1.0;
uniform float wave_strength = 1.0;
// 1 for the Diorama sea, ported from the web slice (diorama-water.ts).
uniform float diorama_sea = 0.0;

float d_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float d_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(d_hash(i), d_hash(i + vec2(1.0, 0.0)), f.x), mix(d_hash(i + vec2(0.0, 1.0)), d_hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float d_fbm(vec2 p) {
	float sum = 0.0;
	float amp = 0.5;
	for (int i = 0; i < 4; i++) {
		sum += d_noise(p) * amp;
		p = p * 2.03 + vec2(17.0, 9.0);
		amp *= 0.5;
	}
	return sum / 0.9375;
}

// Painted, unlit sea: pale aqua over the sand, a broad turquoise shelf, the
// drop to deep blue, waves rolling in along the shape of the coast.
vec4 diorama_water(vec2 w, float depth, float t) {
	float deepness = smoothstep(0.3, 1.5, depth);
	vec3 col = mix(vec3(0.159, 0.716, 0.624), vec3(0.028, 0.474, 0.509), smoothstep(0.0, 0.28, depth));
	col = mix(col, vec3(0.008, 0.042, 0.125), deepness);
	col *= 0.8 + 0.4 * mix(d_fbm(w * 0.7 + vec2(t * 0.05, t * 0.03)), 0.5, 0.5 * deepness);
	// Open water is mottled with lighter streaks of wind-driven wave.
	float chop = d_fbm(w * vec2(1.6, 3.4) + vec2(t * 0.08, t * 0.05) + 20.0);
	col += vec3(0.015, 0.035, 0.05) * smoothstep(0.35, 0.8, chop) * deepness * 0.3;
	float streak = d_noise(w * vec2(0.9, 7.0) + vec2(t * 0.12, t * 0.03) + 60.0) * (0.5 + 0.5 * chop);
	col += vec3(0.03, 0.055, 0.07) * smoothstep(0.45, 0.8, streak) * smoothstep(0.3, 0.9, deepness) * 0.14;
	// Broad lighter reaches drift across it, and the sun glitters on the chop.
	col = mix(col, col * vec3(0.82, 1.08, 1.16) * 1.12, smoothstep(0.42, 0.75, d_fbm(w * 0.17 + t * 0.012 + 33.0)) * deepness * 0.4);
	float glint = d_noise(w * vec2(3.0, 13.0) + vec2(t * 0.3, -t * 0.2)) * d_noise(w * vec2(2.2, 8.0) - vec2(t * 0.25, t * 0.15) + 3.0);
	col += vec3(0.06, 0.085, 0.09) * smoothstep(0.5, 0.85, glint) * (0.25 - 0.1 * deepness);
	col *= 1.0 + 0.1 * deepness * (d_fbm(w * 0.35 + vec2(t * 0.03, t * 0.02) + 71.0) - 0.5) * 2.0;
	// Soft dappled light over the shelf.
	vec2 cp = w + (vec2(d_noise(w * 1.1 + t * 0.05), d_noise(w * 1.1 + 7.0 - t * 0.04)) - 0.5) * 0.5;
	float net = d_noise(cp * 3.4 + vec2(t * 0.1, -t * 0.07)) - d_noise(cp * 3.8 - vec2(t * 0.08, t * 0.06) + 9.0);
	float caustic = pow(1.0 - min(1.0, abs(net) * 2.2), 3.0) * (1.0 - deepness) * smoothstep(0.03, 0.2, depth);
	col += caustic * vec3(0.1, 0.14, 0.12);
	// At the waterline the water thins to a pale sandy aqua.
	col = mix(vec3(0.5, 0.74, 0.66), col, smoothstep(0.0, 0.06, depth));
	// Open water held to about the land's saturation.
	col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, 1.0 - 0.34 * deepness);
	// Each wave front is a sharp white edge with a lacy tail that thins as it
	// runs up the beach.
	float lace = d_fbm(w * 5.0 + vec2(t * 0.2, 0.0));
	float wobble = d_noise(w * 0.6 + 4.0) * 2.2 + d_noise(w * 2.3) * 0.5;
	float phase = fract(depth * 8.0 + t * 0.11 + wobble);
	float front = smoothstep(0.0, 0.05, phase) * (1.0 - smoothstep(0.05, 0.26, phase));
	float reach_in = (1.0 - smoothstep(0.1, 0.32, depth)) * smoothstep(0.0, 0.03, depth);
	float roller = front * reach_in * smoothstep(0.32, 0.62, lace + front * 0.35);
	// The swash at the waterline: solid white at its lip, lace behind.
	float lap = 0.03 + 0.02 * sin(t * 0.9 + d_noise(w * 1.3) * 6.28);
	float lip = (1.0 - smoothstep(lap * 0.3, lap * 0.3 + 0.008, depth)) * smoothstep(-0.003, 0.002, depth);
	float swash = (1.0 - smoothstep(lap, lap + 0.07, depth)) * smoothstep(0.46, 0.66, lace);
	lip *= 0.55 + 0.45 * smoothstep(0.35, 0.6, lace);
	float foam = clamp(max(lip * 0.9, max(swash * 0.3, roller * 0.75)), 0.0, 1.0);
	// Dimmed to sit with the land under this tone mapping; foam stays white.
	col = mix(col * 0.74, vec3(0.905, 0.965, 0.939), foam);
	// Opaque from a hair past the edge: the sand bed never shows through.
	float alpha = max(0.98 * smoothstep(-0.002, 0.006, depth), foam * 0.95);
	return vec4(col, alpha);
}

varying vec3 world_pos;

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	world_pos.xz += world_wrap.xy;
}

void fragment() {
	vec2 xz = world_pos.xz;
	// The world wraps (WorldWrap): there is no open sea past its edge.
	float depth = max(-surface_height(xz), 0.0);
	depth = mix(depth, 0.12, river);
	if (diorama_sea > 0.5 && river < 0.5) {
		float signed_depth = -surface_height(xz);
		vec4 sea = diorama_water(xz, signed_depth, TIME);
		vec3 sea_albedo = vec3(0.0);
		vec3 sea_light = sea.rgb;
		apply_storm(sea_albedo, sea_light, xz, length(VERTEX));
		ALBEDO = sea_albedo;
		EMISSION = sea_light;
		ROUGHNESS = 1.0;
		SPECULAR = 0.0;
		ALPHA = sea.a * step(-0.012, signed_depth);
	} else {

	// Gentle swell only: the surface stays clean and readable.
	vec2 flow = vec2(TIME * 0.015, TIME * 0.01);
	vec3 n1 = texture(wave_normal_tex, xz * 0.09 + flow).rgb * 2.0 - 1.0;
	vec3 n2 = texture(wave_normal_tex, xz * 0.31 - flow * 1.6).rgb * 2.0 - 1.0;
	vec3 n = normalize(vec3((n1.x * 0.35 + n2.x * 0.2) * wave_strength, 1.6, (n1.y * 0.35 + n2.y * 0.2) * wave_strength));
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);

	// Body colour by depth: turquoise shallows, through teal, to deep blue.
	vec3 body = mix(shallow_color, mid_color, smoothstep(0.05, 0.85, depth));
	body = mix(body, deep_color, smoothstep(0.6, 1.3, depth));
	float swell = texture(detail_tex, xz * 0.03 + flow * 0.6).r;
	body *= 0.93 + swell * 0.14;

	// Foam: a solid line where water meets land, and two thin wave lines
	// that travel towards the shore and fade as they arrive.
	float wobble = texture(detail_tex, xz * 0.35).r;
	float shore = smoothstep(0.05, 0.03, depth);
	float travel = fract(depth * 3.2 + TIME * 0.12 + wobble * 0.35);
	float lines = smoothstep(0.09, 0.0, abs(travel - 0.5)) * smoothstep(0.42, 0.1, depth) * smoothstep(0.03, 0.08, depth);
	float foam = clamp(shore + lines * 0.7 * foam_lines, 0.0, 1.0) * (1.0 - river * 0.7);

	vec3 albedo = mix(body * 0.6, vec3(1.0), foam);
	vec3 emission = body * 0.28 * (1.0 - foam);
	apply_storm(albedo, emission, xz, length(VERTEX));
	float storm = storm_cover(xz).x;
	ALBEDO = albedo;
	EMISSION = emission;
	ROUGHNESS = mix(mix(mix(0.18, 0.06, step(1.5, wave_strength)), 0.8, foam), 1.0, storm);
	SPECULAR = 0.5;
	// Shallows are see-through so the beach slides under the water.
	ALPHA = smoothstep(0.0, 0.012, depth + river) * mix(0.62, 1.0, max(max(smoothstep(0.0, 0.3, depth), foam), storm));
	}
}
