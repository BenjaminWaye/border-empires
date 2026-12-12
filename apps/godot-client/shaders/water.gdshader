shader_type spatial;
render_mode cull_back;
// Sea and river surface. Colour follows the true depth of the seabed under
// each point, the shallows show the refracted bed through moving ripples,
// foam gathers on the shoreline and rolls in as wave lines, and the sun
// glitters off the wave normals.

#include "res://shaders/terrain_height.gdshaderinc"

uniform sampler2D screen_tex : hint_screen_texture, filter_linear, repeat_disable;
uniform sampler2D wave_normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D detail_tex : filter_linear_mipmap, repeat_enable;
uniform vec3 shallow_color : source_color = vec3(0.1, 0.6, 0.58);
uniform vec3 mid_color : source_color = vec3(0.03, 0.29, 0.4);
uniform vec3 deep_color : source_color = vec3(0.012, 0.075, 0.17);
uniform float river = 0.0;

varying vec3 world_pos;

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 xz = world_pos.xz;
	vec2 inside = step(vec2(0.0), xz) * step(xz, world_size);
	float depth = mix(0.95, max(-surface_height(xz), 0.0), inside.x * inside.y);
	depth = mix(depth, 0.1, river);

	vec2 flow = vec2(TIME * 0.02, TIME * 0.013);
	vec3 n1 = texture(wave_normal_tex, xz * 0.07 + flow).rgb * 2.0 - 1.0;
	vec3 n2 = texture(wave_normal_tex, xz * 0.21 - flow * 1.7).rgb * 2.0 - 1.0;
	vec3 n3 = texture(wave_normal_tex, xz * 0.83 + flow * 2.6).rgb * 2.0 - 1.0;
	vec2 ripple = n1.xy * 0.6 + n2.xy * 0.45 + n3.xy * 0.3;
	vec3 n = normalize(vec3(ripple.x, 1.1, ripple.y));
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);

	// Body colour by depth: turquoise shallows, through teal, to deep blue.
	vec3 body = mix(shallow_color, mid_color, smoothstep(0.03, 0.34, depth));
	body = mix(body, deep_color, smoothstep(0.3, 0.9, depth));
	// Long swells brighten and darken the open sea.
	float swell = texture(detail_tex, xz * 0.035 + flow * 0.8).r;
	body *= 0.82 + swell * 0.36;

	// The bed shows through the shallows, bent by the ripples.
	vec3 bed = textureLod(screen_tex, SCREEN_UV + ripple * 0.006, 0.0).rgb;
	float clarity = exp(-depth * 9.0) * (1.0 - river * 0.5);

	// Foam: the breaking line at the shore, wave lines rolling in behind it,
	// and scattered whitecaps further out.
	float flecks = texture(detail_tex, xz * 0.5 + flow * 2.0).r;
	float roll = sin(depth * 38.0 + TIME * 1.3 + flecks * 5.0) * 0.5 + 0.5;
	float foam = smoothstep(0.045, 0.0, depth);
	foam += smoothstep(0.3, 0.04, depth) * smoothstep(0.72, 0.95, roll) * smoothstep(0.25, 0.6, flecks) * 0.8;
	foam += smoothstep(0.78, 0.9, swell * 0.55 + flecks * 0.5) * smoothstep(0.2, 0.6, depth) * 0.1;
	foam = clamp(foam * (1.0 - river * 0.8), 0.0, 1.0);

	vec3 water = mix(body, bed * mix(vec3(1.0), shallow_color * 1.5, 0.5), clarity);
	ALBEDO = mix(body * 0.55, vec3(0.95, 0.98, 1.0), foam);
	// Scattered light gives the water its own colour whatever the sun angle;
	// the refracted bed is already lit, so it is emitted rather than relit.
	EMISSION = mix(water * 0.38, vec3(0.0), foam);
	ROUGHNESS = mix(0.07, 0.6, foam);
	SPECULAR = 0.65;
	ALPHA = smoothstep(0.0, 0.012, depth + river);
}
