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

varying vec3 world_pos;

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 xz = world_pos.xz;
	vec2 inside = step(vec2(0.0), xz) * step(xz, world_size);
	float depth = mix(0.95, max(-surface_height(xz), 0.0), inside.x * inside.y);
	depth = mix(depth, 0.12, river);

	// Gentle swell only: the surface stays clean and readable.
	vec2 flow = vec2(TIME * 0.015, TIME * 0.01);
	vec3 n1 = texture(wave_normal_tex, xz * 0.09 + flow).rgb * 2.0 - 1.0;
	vec3 n2 = texture(wave_normal_tex, xz * 0.31 - flow * 1.6).rgb * 2.0 - 1.0;
	vec3 n = normalize(vec3((n1.x * 0.35 + n2.x * 0.2) * wave_strength, 1.6, (n1.y * 0.35 + n2.y * 0.2) * wave_strength));
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);

	// Body colour by depth: turquoise shallows, through teal, to deep blue.
	vec3 body = mix(shallow_color, mid_color, smoothstep(0.06, 0.6, depth));
	body = mix(body, deep_color, smoothstep(0.35, 0.9, depth));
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
	apply_storm(albedo, emission, xz);
	float storm = storm_cover(xz).x;
	ALBEDO = albedo;
	EMISSION = emission;
	ROUGHNESS = mix(mix(mix(0.18, 0.06, step(1.5, wave_strength)), 0.8, foam), 1.0, storm);
	SPECULAR = 0.5;
	// Shallows are see-through so the beach slides under the water.
	ALPHA = smoothstep(0.0, 0.012, depth + river) * mix(0.62, 1.0, max(max(smoothstep(0.0, 0.3, depth), foam), storm));
}
