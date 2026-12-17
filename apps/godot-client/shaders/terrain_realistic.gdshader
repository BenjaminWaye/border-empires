shader_type spatial;
// Realistic terrain for the --realistic slice: photo-scanned ground
// materials (grass, sand, rock, snow, forest floor) blended by biome, slope
// and height over the same relief as the stylised shader. Layers live in
// texture arrays so the shader stays within mobile sampler limits.

#include "res://shaders/terrain_height.gdshaderinc"
#include "res://shaders/terrain_overlay.gdshaderinc"

const float GRASS = 0.0;
const float SAND = 1.0;
const float ROCK = 2.0;
const float SNOW = 3.0;
const float FOREST = 4.0;

uniform sampler2D color_tex : source_color, filter_linear, repeat_enable;
// r: mountain, g: snow biome, b: sand biome, a: forest (linear filtered).
uniform sampler2D mask_tex : filter_linear, repeat_enable;
uniform sampler2D detail_tex : filter_linear_mipmap, repeat_enable;
uniform sampler2DArray albedo_layers : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2DArray normal_layers : filter_linear_mipmap_anisotropic, repeat_enable;
// r: ambient occlusion, g: roughness.
uniform sampler2DArray arm_layers : filter_linear_mipmap_anisotropic, repeat_enable;

varying vec3 world_pos;
varying vec3 world_normal;
varying vec3 shape; // ridge, mountain mask, base height

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	world_pos.xz += world_wrap.xy;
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

// Mean colour of each scan (linear), so a layer can be used as detail over
// a chosen ground colour instead of dictating the palette.
const vec3 LAYER_MEAN[5] = vec3[](
	vec3(0.316, 0.231, 0.099), vec3(0.227, 0.17, 0.104), vec3(0.231, 0.142, 0.08),
	vec3(0.415, 0.364, 0.426), vec3(0.151, 0.099, 0.053));

// Scanned detail at two scales (which hides the repeat), recoloured to
// `target`: the scan supplies the texture, the game supplies the colour.
vec3 layer_albedo(vec2 uv, float layer, float mix_amount, vec3 target) {
	vec3 near = texture(albedo_layers, vec3(uv, layer)).rgb;
	vec3 far = texture(albedo_layers, vec3(uv * 0.17 + 0.37, layer)).rgb;
	vec3 detail = mix(near, far, mix_amount) / LAYER_MEAN[int(layer)];
	return target * clamp(detail, 0.25, 2.2);
}

void fragment() {
	vec2 xz = world_pos.xz;
	float h = world_pos.y;
	vec3 n = normalize(world_normal);
	float slope = 1.0 - n.y;
	vec4 masks = texture(mask_tex, xz / world_size);
	float mountain = smoothstep(0.3, 0.7, masks.r);
	float macro = texture(detail_tex, xz * 0.045).r;
	float fine = texture(detail_tex, xz * 0.6).r;
	float base = shape.z;

	// Layer weights. Noise breaks every boundary so nothing follows a tile.
	float wobble = (fine - 0.5) * 0.5 + (macro - 0.5) * 0.3;
	float w_rock = max(smoothstep(0.16, 0.34, slope + wobble * 0.2) * step(0.3, h), mountain);
	float snow_line = mix(2.0, 0.9, masks.g) + wobble * 0.6;
	float w_snow = smoothstep(snow_line, snow_line + 0.25, h) * smoothstep(0.8, 0.45, slope);
	w_snow = max(w_snow, smoothstep(0.4, 0.7, masks.g + wobble) * smoothstep(0.45, 0.25, slope) * (1.0 - mountain));
	float beach = smoothstep(0.13, 0.03, base + wobble * 0.06) * (1.0 - mountain);
	float w_sand = max(smoothstep(0.35, 0.65, masks.b + wobble), beach);
	float w_forest = smoothstep(0.35, 0.65, masks.a + wobble) * (1.0 - w_sand);

	vec2 uv = xz * 0.42;
	float far_mix = 0.35 + macro * 0.3;
	vec3 tint = texture(color_tex, xz / world_size).rgb;
	// Grass takes the biome colour: lusher, drier or darker by tile.
	vec3 albedo = layer_albedo(uv, GRASS, far_mix, tint * 0.8);
	albedo *= 0.85 + macro * 0.35;
	vec3 nm = texture(normal_layers, vec3(uv, GRASS)).rgb;
	vec2 arm = texture(arm_layers, vec3(uv, GRASS)).rg;

	albedo = mix(albedo, layer_albedo(uv, FOREST, far_mix, vec3(0.1, 0.16, 0.06)), w_forest);
	nm = mix(nm, texture(normal_layers, vec3(uv, FOREST)).rgb, w_forest);
	arm = mix(arm, texture(arm_layers, vec3(uv, FOREST)).rg, w_forest);

	albedo = mix(albedo, layer_albedo(uv * 0.7, SAND, far_mix, vec3(0.44, 0.33, 0.19)), w_sand);
	nm = mix(nm, texture(normal_layers, vec3(uv * 0.7, SAND)).rgb, w_sand);
	arm = mix(arm, texture(arm_layers, vec3(uv * 0.7, SAND)).rg, w_sand);

	// Rock is projected from the side on cliffs so it does not stretch.
	vec3 side = abs(n);
	vec2 cliff_uv = mix(vec2(xz.y, h), vec2(xz.x, h), step(side.x, side.z)) * 0.45;
	float cliff = smoothstep(0.35, 0.6, slope);
	vec3 rock = mix(layer_albedo(uv * 0.5, ROCK, far_mix, vec3(0.34, 0.31, 0.28)), layer_albedo(cliff_uv, ROCK, 0.0, vec3(0.34, 0.31, 0.28)), cliff);
	albedo = mix(albedo, rock * (0.8 + shape.x * 0.35), w_rock);
	nm = mix(nm, texture(normal_layers, vec3(mix(uv * 0.5, cliff_uv, cliff), ROCK)).rgb, w_rock);
	arm = mix(arm, texture(arm_layers, vec3(mix(uv * 0.5, cliff_uv, cliff), ROCK)).rg, w_rock);

	albedo = mix(albedo, layer_albedo(uv * 0.6, SNOW, far_mix, vec3(0.86, 0.89, 0.93)), w_snow);
	nm = mix(nm, texture(normal_layers, vec3(uv * 0.6, SNOW)).rgb, w_snow);
	arm = mix(arm, texture(arm_layers, vec3(uv * 0.6, SNOW)).rg, w_snow);

	// Wet sand at the waterline, then the bed darkening with depth.
	float wet = smoothstep(0.035, -0.02, h);
	albedo = mix(albedo, albedo * vec3(0.55, 0.5, 0.45), wet);
	albedo = mix(albedo, albedo * vec3(0.45, 0.6, 0.6), smoothstep(-0.05, -0.5, h));

	vec3 emission = vec3(0.0);
	apply_overlays(albedo, emission, xz, h, masks.r, w_rock);

	float cloud = texture(detail_tex, xz * 0.012 + vec2(TIME * 0.004, TIME * 0.0025)).r;
	albedo *= mix(1.0, 0.8, smoothstep(0.52, 0.72, cloud));

	vec2 bump = (nm.xy * 2.0 - 1.0) * mix(0.9, 1.5, w_rock);
	n = normalize(n + vec3(bump.x, 0.0, -bump.y));
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);
	ALBEDO = albedo;
	EMISSION = emission;
	ROUGHNESS = mix(arm.g, 0.3, wet * 0.8);
	SPECULAR = mix(0.3, 0.6, wet);
	AO = arm.r * mix(1.0, 0.65 + shape.x * 0.35, shape.y);
}
