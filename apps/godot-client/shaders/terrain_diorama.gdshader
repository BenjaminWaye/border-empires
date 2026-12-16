shader_type spatial;
// Terrain in the Diorama look (docs/visual-upgrade, direction 3): smooth
// painted ground with bare-earth patches, mountains as sculpted rock with
// real stone detail, ledge grass and pale scree, the live game's territory
// marks, and a charcoal storm over unexplored land.

#include "res://shaders/terrain_height.gdshaderinc"
#include "res://shaders/terrain_overlay.gdshaderinc"
#include "res://shaders/terrain_fog.gdshaderinc"

uniform sampler2D color_tex : source_color, filter_linear, repeat_disable;
// r: mountain, g: snow biome, b: sand biome, a: forest (linear tile masks).
uniform sampler2D mask_tex : filter_linear, repeat_disable;
uniform sampler2D detail_tex : filter_linear_mipmap, repeat_enable;
uniform sampler2D detail_normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D cell_tex : filter_linear_mipmap, repeat_enable;
uniform sampler2D rock_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D grass_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_normal_tex : filter_linear_mipmap_anisotropic, repeat_enable;

varying vec3 world_pos;
varying vec3 shape; // ridge, mountain mask, base height

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec4 s = surface(world_pos.xz);
	VERTEX.y = s.x;
	world_pos.y = s.x;
	shape = s.yzw;
	float e = 0.2;
	float hx = surface_height(world_pos.xz + vec2(e, 0.0));
	float hz = surface_height(world_pos.xz + vec2(0.0, e));
	NORMAL = normalize(vec3(s.x - hx, e, s.x - hz));
}

float luma(vec3 c) {
	return dot(c, vec3(0.299, 0.587, 0.114));
}

void fragment() {
	vec2 xz = world_pos.xz;
	float h = world_pos.y;
	// Normal from the height function itself, finer than the mesh.
	float e = 0.07;
	float h0 = surface_height(xz);
	vec3 n = normalize(vec3(h0 - surface_height(xz + vec2(e, 0.0)), e, h0 - surface_height(xz + vec2(0.0, e))));
	vec4 masks = texture(mask_tex, xz / world_size);
	float mountain = smoothstep(0.2, 0.6, masks.r);
	float slope = 1.0 - n.y;

	float wobble = texture(detail_tex, xz * 0.23 + vec2(0.31, 0.77)).r;
	float wobble2 = texture(detail_tex, xz * 0.29 + vec2(0.63, 0.12)).r;
	vec2 p = xz + (vec2(wobble, wobble2) - 0.5) * 1.7 - 0.5;
	vec2 blend = smoothstep(vec2(0.0), vec2(1.0), fract(p));
	vec3 albedo = texture(color_tex, (floor(p) + 0.5 + blend) / world_size).rgb;

	// Painted ground: broad light and dark washes, then bare earth breaking
	// through the turf along a ragged edge.
	float wash = texture(detail_tex, xz * 0.045).r;
	float wash_fine = texture(detail_tex, xz * 0.21 + vec2(0.5, 0.2)).r;
	albedo *= 0.97 + smoothstep(0.25, 0.75, wash) * 0.06 + (wash_fine - 0.5) * 0.06;
	// Broad warm and cool drifts so no two meadows are the same green.
	float drift = texture(detail_tex, xz * 0.013 + vec2(0.17, 0.61)).r;
	albedo = mix(albedo * vec3(0.96, 1.0, 0.94), albedo * vec3(1.0, 1.03, 0.95), smoothstep(0.3, 0.7, drift));
	// Shade pooled under the forest canopy.
	albedo *= mix(1.0, 0.58, smoothstep(0.06, 0.5, masks.a));
	float turf = (1.0 - masks.b) * (1.0 - masks.g) * (1.0 - masks.a) * (1.0 - mountain);
	float earth_field = texture(detail_tex, xz * 0.017 + vec2(0.83, 0.41)).r + (wash_fine - 0.5) * 0.14;
	float blades = luma(texture(grass_tex, xz * 1.3).rgb);
	
	// Slow light and dark drift, six to ten tiles across.
	float sweep = texture(detail_tex, xz * 0.009 + vec2(0.44, 0.08)).r;
	albedo *= mix(1.0, mix(0.92, 1.08, smoothstep(0.3, 0.7, sweep)), turf);
	// Broad two-tone mottling, several tiles across.
	float mottle = texture(detail_tex, xz * 0.031 + vec2(0.71, 0.23)).r;
	albedo *= mix(1.0, mix(0.96, 1.06, smoothstep(0.35, 0.65, mottle)), turf);
	// Turf dries to straw, then gives way to warm tan earth: no hard rim.
	float open_ground = turf * (1.0 - smoothstep(0.4, 0.52, h));
	float dry = smoothstep(0.58, 0.65, earth_field + (wobble - 0.5) * 0.08) * open_ground;
	albedo = mix(albedo, vec3(0.36, 0.34, 0.09) * (0.85 + wash_fine * 0.3), dry * 0.45);
	float bare = smoothstep(0.64, 0.69, earth_field + (wash_fine - 0.5) * 0.12 + (wobble2 - 0.5) * 0.06) * open_ground;
	vec3 earth = mix(vec3(0.54, 0.4, 0.18), vec3(0.62, 0.47, 0.23), wash_fine);
	albedo = mix(albedo, earth, bare * 0.9);

	// Rock: scanned stone detail re-toned to warm painted cliffs, darker in
	// the clefts, with strata, grass on the ledges and scree at the foot.
	vec3 tri = pow(abs(n), vec3(4.0));
	tri /= tri.x + tri.y + tri.z;
	vec3 stone_x = texture(rock_tex, vec2(xz.y, h) * 0.55).rgb;
	vec3 stone_y = texture(rock_tex, xz * 0.55).rgb;
	vec3 stone_z = texture(rock_tex, vec2(xz.x, h) * 0.55).rgb;
	float grain = luma(stone_x * tri.x + stone_y * tri.y + stone_z * tri.z);
	float strata = sin(h * 9.0 + wobble * 5.0 + wash_fine * 3.0) * 0.5 + 0.5;
	float lit = clamp(0.5 + n.y * 0.35 + (grain - 0.35) * 0.8 + (strata - 0.5) * 0.14, 0.0, 1.0);
	vec3 rock = mix(vec3(0.13, 0.11, 0.09), vec3(0.6, 0.5, 0.38), lit);
	float rocky = max(smoothstep(0.24, 0.4, slope) * step(0.3, h), mountain * smoothstep(0.45, 0.8, h));
	float scree = mountain * (1.0 - rocky);
	float pebble = texture(cell_tex, xz * 1.7).r;
	albedo = mix(albedo, mix(vec3(0.34, 0.29, 0.22), vec3(0.46, 0.4, 0.31), pebble), scree * 0.9);
	// Bare dirt on the shoulders, so a range never sits on a green mound.
	vec2 reach = vec2(1.0) / world_size;
	float range_near = max(max(texture(mask_tex, xz / world_size + vec2(reach.x, 0.0)).r, texture(mask_tex, xz / world_size - vec2(reach.x, 0.0)).r), max(texture(mask_tex, xz / world_size + vec2(0.0, reach.y)).r, texture(mask_tex, xz / world_size - vec2(0.0, reach.y)).r));
	range_near = smoothstep(0.05, 0.4, max(range_near, masks.r));
	albedo = mix(albedo, mix(vec3(0.31, 0.26, 0.2), vec3(0.43, 0.37, 0.28), pebble), max(smoothstep(0.03, 0.26, masks.r + (wobble - 0.5) * 0.14 + (pebble - 0.5) * 0.06), range_near * smoothstep(0.29, 0.4, h + (wobble - 0.5) * 0.08 + (pebble - 0.5) * 0.04)) * (1.0 - masks.g) * (1.0 - masks.a) * 0.9);
	albedo = mix(albedo, rock, rocky);
	float ledge = mountain * smoothstep(0.86, 0.95, n.y) * smoothstep(0.45, 0.6, wash + wobble * 0.3) * smoothstep(0.9, 1.3, h);
	albedo = mix(albedo, vec3(0.2, 0.3, 0.1), ledge * 0.3);

	// Snow biome only: no snow caps on temperate mountains.
	float snow = masks.g * smoothstep(0.5, 0.25, slope);
	albedo = mix(albedo, vec3(0.93, 0.95, 0.97), snow);

	// Shore: warm beach, wet rim, pale seabed.
	float base = shape.z;
	float beach = smoothstep(0.13, 0.04, base) * (1.0 - mountain);
	albedo = mix(albedo, vec3(0.62, 0.52, 0.32), beach);
	albedo = mix(albedo, vec3(0.75, 0.68, 0.5), smoothstep(0.03, -0.03, base));
	albedo = mix(albedo, vec3(0.6, 0.74, 0.66), smoothstep(-0.05, -0.5, h));

	vec3 emission = vec3(0.0);
	apply_overlays(albedo, emission, xz, h, masks.r, max(rocky, smoothstep(0.35, 0.6, masks.a)));
	apply_storm(albedo, emission, xz);

	// Stone relief only on rock; ground stays smooth.
	vec3 bump_x = texture(rock_normal_tex, vec2(xz.y, h) * 0.55).rgb * 2.0 - 1.0;
	vec3 bump_y = texture(rock_normal_tex, xz * 0.55).rgb * 2.0 - 1.0;
	vec3 bump_z = texture(rock_normal_tex, vec2(xz.x, h) * 0.55).rgb * 2.0 - 1.0;
	vec3 bump = vec3(bump_y.x * tri.y + bump_z.x * tri.z, 0.0, bump_y.y * tri.y + bump_x.x * tri.x) + vec3(0.0, (bump_x.y * tri.x + bump_z.y * tri.z), 0.0);
	n = normalize(n + bump * 0.22 * rocky * (1.0 - storm_cover(xz).x));

	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);
	ALBEDO = albedo;
	EMISSION = emission;
	ROUGHNESS = 1.0;
	SPECULAR = 0.05;
	AO = mix(1.0, 0.62 + shape.x * 0.38, shape.y);
}
