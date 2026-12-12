shader_type spatial;
// Terrain surface in a stylised, faceted look that matches the low-poly
// models: relief over the tile height field, flat painted ground colours,
// clean rock and snow, a bright beach, territory borders, tile grid and
// selection. Everything per-tile comes from textures, so a tile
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

// Owner alpha is the empire id (1..127), plus 128 on garrisoned tiles.
float owner_key(float alpha) {
	return mod(floor(alpha * 255.0 + 0.5), 128.0);
}

float owner_id(vec2 tile) {
	return owner_key(texture(owner_tex, (tile + 0.5) / world_size).a);
}

void fragment() {
	vec2 xz = world_pos.xz;
	float h = world_pos.y;
	vec3 smooth_n = normalize(world_normal);
	// Faceted normal from the drawn triangles, so terrain shares the flat
	// low-poly shading of the models standing on it.
	vec3 facet = normalize(cross(dFdy(world_pos), dFdx(world_pos)));
	facet *= sign(facet.y + 0.0001);
	vec3 masks = texture(mask_tex, xz / world_size).rgb;
	float mountain = smoothstep(0.3, 0.7, masks.r);
	vec3 n = normalize(mix(smooth_n, facet, mix(0.55, 1.0, mountain)));
	float slope = 1.0 - n.y;

	// Biome colour with a soft organic edge between tiles.
	float wobble = texture(detail_tex, xz * 0.23 + vec2(0.31, 0.77)).r;
	float wobble2 = texture(detail_tex, xz * 0.29 + vec2(0.63, 0.12)).r;
	vec2 p = xz + (vec2(wobble, wobble2) - 0.5) * 0.7 - 0.5;
	vec2 blend = smoothstep(vec2(0.4), vec2(0.6), fract(p));
	vec3 albedo = texture(color_tex, (floor(p) + 0.5 + blend) / world_size).rgb;
	// Painted variation: broad light and dark patches, no fine grain.
	float patch_tone = texture(detail_tex, xz * 0.045).r;
	albedo *= 0.9 + smoothstep(0.3, 0.7, patch_tone) * 0.2;
	// Sand: soft dune bands.
	float dune = sin((xz.x * 0.6 + xz.y * 0.9) * 2.4 + wobble * 5.0) * 0.5 + 0.5;
	albedo = mix(albedo, albedo * (0.94 + dune * 0.1), masks.b);

	// Rock: clean two-tone stone on steep ground and mountains.
	vec3 rock = mix(vec3(0.4, 0.37, 0.35), vec3(0.62, 0.59, 0.54), smoothstep(0.1, 0.7, n.y));
	rock = mix(rock, rock * vec3(1.06, 0.98, 0.9), smoothstep(0.4, 0.65, patch_tone));
	float rocky = max(smoothstep(0.2, 0.36, slope) * step(0.3, h), mountain);
	albedo = mix(albedo, rock, rocky);

	// Snow: a crisp cap above the snow line, lower on snow biomes.
	float snow_line = mix(2.1, 0.9, masks.g) + (wobble - 0.5) * 0.35;
	float snow = smoothstep(snow_line, snow_line + 0.08, h) * smoothstep(0.75, 0.5, slope);
	snow = max(snow, masks.g * smoothstep(0.45, 0.25, slope) * (1.0 - mountain));
	albedo = mix(albedo, vec3(0.96, 0.98, 1.0), snow);

	// Shore: a bright beach, a darker wet rim, then pale seabed.
	float base = shape.z;
	float beach = smoothstep(0.13, 0.04, base) * (1.0 - mountain);
	albedo = mix(albedo, vec3(0.86, 0.77, 0.55), beach);
	albedo = mix(albedo, vec3(0.74, 0.66, 0.47), smoothstep(0.03, -0.03, base));
	albedo = mix(albedo, vec3(0.62, 0.72, 0.62), smoothstep(-0.05, -0.5, h));

	// Territory: diagonal dashes over the owner's land inside a solid outline;
	// garrisoned tiles are filled solid.
	vec2 tile = floor(xz);
	vec2 f = fract(xz);
	vec4 owner = texture(owner_tex, (tile + 0.5) / world_size);
	float land_mask = smoothstep(0.02, 0.08, h) * (1.0 - smoothstep(0.03, 0.25, masks.r));
	vec3 emission = vec3(0.0);
	if (owner.a > 0.0) {
		float me = owner_key(owner.a);
		float garrisoned = step(0.5, owner.a);
		float d = 1.0;
		if (owner_id(tile + vec2(-1.0, 0.0)) != me) d = min(d, f.x);
		if (owner_id(tile + vec2(1.0, 0.0)) != me) d = min(d, 1.0 - f.x);
		if (owner_id(tile + vec2(0.0, -1.0)) != me) d = min(d, f.y);
		if (owner_id(tile + vec2(0.0, 1.0)) != me) d = min(d, 1.0 - f.y);
		vec3 tint = mix(owner.rgb, vec3(1.0), 0.2);
		float line_width = mix(0.07, 0.3, overview);
		float line = 1.0 - smoothstep(line_width, line_width + 0.03, d);
		// Ownership reads as diagonal dashes, as in the live game; from far
		// out they merge into a light fill.
		float stripe = abs(fract((xz.x + xz.y) * 4.0) - 0.5);
		float dashes = 1.0 - smoothstep(0.07, 0.1, stripe);
		float hatch = mix(dashes * 0.7, 0.3, overview) * (1.0 - mountain);
		// Garrisoned land is a solid, saturated fill instead of dashes.
		float cover = mix(hatch, 0.62, garrisoned);
		albedo = mix(albedo, mix(tint, owner.rgb, garrisoned), cover * land_mask);
		albedo = mix(albedo, mix(tint, vec3(1.0), 0.45), line * land_mask);
		emission = tint * line * 0.2 * land_mask;
	}

	// Tile grid, faded in by the camera as it zooms close.
	vec2 edge = min(f, 1.0 - f);
	float grid = 1.0 - smoothstep(0.0, 0.02, min(edge.x, edge.y));
	albedo = mix(albedo, albedo * 0.8, grid * grid_strength * land_mask * (1.0 - rocky));

	if (tile == selected_tile) {
		float ring = 1.0 - smoothstep(0.04, 0.12, min(edge.x, edge.y));
		float pulse = 0.65 + 0.35 * sin(TIME * 4.0);
		albedo = mix(albedo, vec3(1.0, 0.92, 0.6), 0.12 + ring * 0.8);
		emission += vec3(1.0, 0.85, 0.45) * ring * pulse;
	}

	// Drifting cloud shadows keep a still map alive.
	float cloud = texture(detail_tex, xz * 0.012 + vec2(TIME * 0.004, TIME * 0.0025)).r;
	albedo *= mix(1.0, 0.86, smoothstep(0.52, 0.72, cloud));

	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);
	ALBEDO = albedo;
	EMISSION = emission;
	ROUGHNESS = 1.0;
	SPECULAR = 0.08;
	AO = mix(1.0, 0.7 + shape.x * 0.3, shape.y);
}
