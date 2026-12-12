shader_type spatial;
// Terrain surface: noise relief over the tile height field, layered ground
// materials (grass, sand, rock, snow, wet shore), territory fill and borders,
// tile grid and selection. Everything per-tile comes from textures, so a tile
// changing owner is one texture update, not a mesh rebuild.

#include "res://shaders/terrain_height.gdshaderinc"

uniform sampler2D color_tex : source_color, filter_linear, repeat_disable;
// r: mountain, g: snow biome, b: sand biome (linear filtered tile masks).
uniform sampler2D mask_tex : filter_linear, repeat_disable;
uniform sampler2D owner_tex : source_color, filter_nearest, repeat_disable;
uniform sampler2D detail_tex : filter_linear_mipmap, repeat_enable;
uniform sampler2D detail_normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D cell_tex : filter_linear_mipmap, repeat_enable;
uniform vec2 selected_tile = vec2(-10.0, -10.0);
uniform float grid_strength = 0.0;
// 0 when the camera is close, 1 when pulled out: widens borders and
// strengthens the fill so territory stays readable from far away.
uniform float overview = 0.0;

varying vec3 world_pos;
varying vec3 world_normal;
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
	world_normal = normalize(vec3(s.x - hx, e, s.x - hz));
	NORMAL = world_normal;
}

float owner_id(vec2 tile) {
	return texture(owner_tex, (tile + 0.5) / world_size).a;
}

void fragment() {
	vec2 xz = world_pos.xz;
	float h = world_pos.y;
	vec3 n = normalize(world_normal);
	float slope = 1.0 - n.y;
	float detail = texture(detail_tex, xz * 0.11).r;
	float fine = texture(detail_tex, xz * 0.9).r;
	float grain = texture(detail_tex, xz * 3.7).r;
	float cells = texture(cell_tex, xz * 0.55).r;
	vec3 masks = texture(mask_tex, xz / world_size).rgb;

	// Biome colour: wobble the lookup with noise and sharpen the blend, so
	// biome edges read as organic boundaries instead of a bilinear blur.
	float wobble = texture(detail_tex, xz * 0.37 + vec2(0.31, 0.77)).r;
	vec2 p = xz + (vec2(fine, wobble) - 0.5) * 0.9 - 0.5;
	vec2 blend = smoothstep(vec2(0.3), vec2(0.7), fract(p));
	vec3 ground = texture(color_tex, (floor(p) + 0.5 + blend) / world_size).rgb;

	// Grass: sunlit crowns, darker hollows, fine blade grain.
	float crown = texture(detail_tex, xz * 0.031).r;
	vec3 albedo = ground * (0.74 + crown * 0.3 + (detail - 0.5) * 0.28);
	albedo *= 0.86 + grain * 0.3;
	albedo = mix(albedo, albedo * vec3(1.12, 1.06, 0.72), smoothstep(0.55, 0.8, wobble) * 0.35 * (1.0 - masks.b));
	// Sand: wind ripples running across the dunes.
	float ripple = sin((xz.x * 0.8 + xz.y * 0.55 + detail * 2.4) * 22.0) * 0.5 + 0.5;
	albedo = mix(albedo, albedo * (0.9 + ripple * 0.14), masks.b);

	// Rock: banded strata on steep ground and on every mountain, cracked by
	// cellular noise and darkened in gullies.
	float strata = sin(h * 19.0 + detail * 7.0 + fine * 2.0) * 0.5 + 0.5;
	vec3 rock = mix(vec3(0.27, 0.27, 0.28), vec3(0.5, 0.49, 0.47), strata * 0.35 + grain * 0.65);
	rock = mix(rock, rock * vec3(1.04, 0.98, 0.9), smoothstep(0.4, 0.7, crown));
	rock *= 0.72 + smoothstep(0.05, 0.4, cells) * 0.36;
	rock *= 0.7 + shape.x * 0.42;
	float rocky = max(smoothstep(0.16, 0.38, slope + (fine - 0.5) * 0.12) * step(0.3, h), smoothstep(0.35, 0.65, masks.r));
	albedo = mix(albedo, rock, rocky);

	// Snow: above the snow line on gentler slopes, lower on snow biomes.
	float snow_line = mix(2.25, 0.9, masks.g);
	float snow = smoothstep(snow_line, snow_line + 0.5, h + (detail - 0.5) * 0.7) * smoothstep(0.62, 0.3, slope);
	snow = max(snow, masks.g * smoothstep(0.5, 0.2, slope) * 0.85 * (1.0 - masks.r));
	albedo = mix(albedo, vec3(0.93, 0.96, 1.0) * (0.9 + grain * 0.12), snow);

	// Shore: dry sand to wet sand to seabed.
	float beach = smoothstep(0.2, 0.05, h) * (1.0 - masks.r);
	albedo = mix(albedo, vec3(0.86, 0.78, 0.58) * (0.88 + grain * 0.2), beach * 0.85);
	float wet = smoothstep(0.07, 0.0, h);
	albedo = mix(albedo, albedo * vec3(0.55, 0.52, 0.5), wet);
	albedo = mix(albedo, vec3(0.3, 0.42, 0.4) * (0.7 + detail * 0.5), smoothstep(-0.02, -0.45, h));

	// Territory: tint the owner's land and draw a brighter band along edges
	// shared with a different owner.
	vec2 tile = floor(xz);
	vec2 f = fract(xz);
	vec4 owner = texture(owner_tex, (tile + 0.5) / world_size);
	float land_mask = smoothstep(0.02, 0.08, h) * (1.0 - smoothstep(0.2, 0.6, masks.r));
	vec3 emission = vec3(0.0);
	if (owner.a > 0.0) {
		float band = 0.0;
		float w = mix(0.2, 0.7, overview);
		if (owner_id(tile + vec2(-1.0, 0.0)) != owner.a) band = max(band, 1.0 - f.x / w);
		if (owner_id(tile + vec2(1.0, 0.0)) != owner.a) band = max(band, 1.0 - (1.0 - f.x) / w);
		if (owner_id(tile + vec2(0.0, -1.0)) != owner.a) band = max(band, 1.0 - f.y / w);
		if (owner_id(tile + vec2(0.0, 1.0)) != owner.a) band = max(band, 1.0 - (1.0 - f.y) / w);
		band = clamp(band, 0.0, 1.0);
		albedo = mix(albedo, owner.rgb, (mix(0.1, 0.4, overview) + 0.28 * band * band) * land_mask);
		float edge_line = smoothstep(0.74, 0.86, band);
		albedo = mix(albedo, mix(owner.rgb, vec3(1.0), 0.35), edge_line * land_mask);
		emission = owner.rgb * edge_line * 0.2 * land_mask;
	}

	// Tile grid, faded in by the camera as it zooms close.
	vec2 edge = min(f, 1.0 - f);
	float grid = 1.0 - smoothstep(0.0, 0.025, min(edge.x, edge.y));
	albedo = mix(albedo, albedo * 0.62, grid * grid_strength * land_mask * (1.0 - rocky));

	if (tile == selected_tile) {
		float ring = 1.0 - smoothstep(0.04, 0.12, min(edge.x, edge.y));
		float pulse = 0.65 + 0.35 * sin(TIME * 4.0);
		albedo = mix(albedo, vec3(1.0, 0.92, 0.6), 0.12 + ring * 0.8);
		emission += vec3(1.0, 0.85, 0.45) * ring * pulse;
	}

	// Drifting cloud shadows keep a still map alive.
	float cloud = texture(detail_tex, xz * 0.012 + vec2(TIME * 0.004, TIME * 0.0025)).r;
	albedo *= mix(1.0, 0.74, smoothstep(0.52, 0.72, cloud));

	// Fine surface normal: the relief normal plus a detail normal map, weaker
	// on snow and stronger on rock.
	vec3 bump = texture(detail_normal_tex, xz * 0.7).rgb * 2.0 - 1.0;
	vec3 bump_fine = texture(detail_normal_tex, xz * 3.1).rgb * 2.0 - 1.0;
	float bump_strength = mix(0.22, 0.6, rocky) * (1.0 - snow * 0.7);
	n = normalize(n + vec3(bump.x + bump_fine.x * 0.6, 0.0, bump.y + bump_fine.y * 0.6) * bump_strength);
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);

	ALBEDO = albedo;
	EMISSION = emission;
	ROUGHNESS = mix(mix(0.92, 0.8, rocky), 0.45, max(snow * 0.6, wet * 0.8));
	SPECULAR = mix(0.25, 0.5, wet);
	AO = mix(1.0, 0.62 + shape.x * 0.38, shape.y);
}
