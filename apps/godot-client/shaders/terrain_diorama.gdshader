shader_type spatial;
// Terrain in the Diorama look (docs/visual-upgrade, direction 3): smooth
// painted ground with bare-earth patches, mountains as sculpted rock with
// real stone detail, ledge grass and pale scree, the live game's territory
// marks, and a charcoal storm over unexplored land.

#include "res://shaders/terrain_height.gdshaderinc"
#include "res://shaders/terrain_overlay.gdshaderinc"
#include "res://shaders/terrain_fog.gdshaderinc"

uniform sampler2D color_tex : source_color, filter_linear, repeat_enable;
// r: mountain, g: snow biome, b: sand biome, a: forest (linear tile masks).
uniform sampler2D mask_tex : filter_linear, repeat_enable;
uniform sampler2D detail_tex : filter_linear_mipmap, repeat_enable;
uniform sampler2D detail_normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D cell_tex : filter_linear_mipmap, repeat_enable;
uniform sampler2D rock_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D grass_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D beach_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_normal_tex : filter_linear_mipmap_anisotropic, repeat_enable;

varying vec3 world_pos;
varying vec3 shape; // ridge, mountain mask, base height

// The lattice triangle under xz (cell size g, tilted so facets never line up
// with the tile grid): xyz its flat normal, w the height of its plane at xz.
vec4 facet_plane(vec2 xz, float g) {
	mat2 turn = mat2(vec2(0.891, 0.454), vec2(-0.454, 0.891));
	mat2 back = transpose(turn);
	vec2 r = (turn * xz) / g;
	vec2 c = floor(r);
	vec2 f = r - c;
	vec2 a;
	vec2 b;
	vec2 d;
	if (fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453) > 0.5) {
		a = vec2(0.0, 0.0);
		b = vec2(1.0, 1.0);
		d = f.x > f.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
	} else {
		a = vec2(1.0, 0.0);
		b = vec2(0.0, 1.0);
		d = f.x + f.y < 1.0 ? vec2(0.0, 0.0) : vec2(1.0, 1.0);
	}
	vec2 pa = back * ((c + a) * g);
	vec2 pb = back * ((c + b) * g);
	vec2 pd = back * ((c + d) * g);
	vec3 va = vec3(pa.x, surface_height(pa), pa.y);
	vec3 vb = vec3(pb.x, surface_height(pb), pb.y);
	vec3 vd = vec3(pd.x, surface_height(pd), pd.y);
	vec3 result = normalize(cross(vb - va, vd - va));
	result = result.y < 0.0 ? -result : result;
	float plane = va.y - (result.x * (xz.x - va.x) + result.z * (xz.y - va.z)) / max(result.y, 0.05);
	return vec4(result, plane);
}

vec3 facet_normal(vec2 xz, float g) {
	return facet_plane(xz, g).xyz;
}

// One flat plane per irregular stone cell: the slope of the ground taken
// across the whole cell, so every cell lights as a single cut face.
vec3 cell_normal(vec2 xz, float g) {
	vec2 r = xz / g;
	vec2 c = floor(r);
	float best = 1e9;
	vec2 site = c;
	for (int j = -1; j <= 1; j++) {
		for (int i = -1; i <= 1; i++) {
			vec2 o = c + vec2(float(i), float(j));
			vec2 jit = fract(sin(vec2(dot(o, vec2(127.1, 311.7)), dot(o, vec2(269.5, 183.3)))) * 43758.5453);
			vec2 q = o + jit;
			float d = dot(q - r, q - r);
			if (d < best) {
				best = d;
				site = q;
			}
		}
	}
	vec2 centre = site * g;
	float e = g * 0.5;
	float dx = surface_height(centre - vec2(e, 0.0)) - surface_height(centre + vec2(e, 0.0));
	float dz = surface_height(centre - vec2(0.0, e)) - surface_height(centre + vec2(0.0, e));
	return normalize(vec3(dx, 2.0 * e, dz));
}

void vertex() {
	// The world wraps on both axes (WorldWrap draws its copies past each
	// seam), so it has no rim: the ground runs on into the copy beside it.
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	world_pos.xz += world_wrap.xy;
	vec4 s = surface(world_pos.xz);
	VERTEX.y = s.x;
	world_pos.y = s.x;
	shape = s.yzw;
	float e = 0.06;
	float hx = surface_height(world_pos.xz + vec2(e, 0.0));
	float hz = surface_height(world_pos.xz + vec2(0.0, e));
	NORMAL = normalize(vec3(s.x - hx, e, s.x - hz));
}

float luma(vec3 c) {
	return dot(c, vec3(0.299, 0.587, 0.114));
}

void fragment() {
	vec2 xz = world_pos.xz;
	// Hills keep the colour of the ground they rise from: every height-keyed
	// choice below (scree, rock, bare earth) sees the ground without them.
	float hill_h = hill_rise(world_pos.xz);
	// Normal from the height function itself, finer than the mesh.
	float e = 0.035;
	float h0 = surface_height(xz);
	// The ground without its hills, from the height function and not the
	// mesh, whose coarser levels would not agree with hill_h.
	float h = hill_h > 0.0 ? surface_with(xz, 0.0).x : h0;
	vec3 n = normalize(vec3(h0 - surface_height(xz + vec2(e, 0.0)), e, h0 - surface_height(xz + vec2(0.0, e))));
	// Hill height here or just beside: a hill's foot and the pits where four
	// hill tiles meet have no rise of their own but are still hill slope.
	float hill_near = max(hill_h, max(max(hill_rise(xz + vec2(0.1, 0.0)), hill_rise(xz - vec2(0.1, 0.0))), max(hill_rise(xz + vec2(0.0, 0.1)), hill_rise(xz - vec2(0.0, 0.1)))));
	if (hill_near > 0.0) {
		// Hills are shaded smooth across their flat triangles, as the live
		// game's averaged vertex normals do. The live game lights them with a
		// strong sky light and a fill light, so slopes there neither bleach in
		// the sun nor go black behind it; this look has one hard low sun, so the
		// hills are lit as if their slopes were gentler.
		float w = 0.05;
		vec3 hn = normalize(vec3(surface_height(xz - vec2(w, 0.0)) - surface_height(xz + vec2(w, 0.0)), 2.0 * w * 2.6, surface_height(xz - vec2(0.0, w)) - surface_height(xz + vec2(0.0, w))));
		n = normalize(mix(n, hn, smoothstep(0.0, 0.02, hill_near)));
	}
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
	albedo = mix(albedo * vec3(0.96, 1.0, 0.94), albedo * vec3(1.0, 1.02, 1.0), smoothstep(0.3, 0.7, drift));
	// Shade pooled under the forest canopy.
	albedo *= mix(vec3(1.0), vec3(0.6, 0.67, 0.62), smoothstep(0.5, 0.98, masks.a));
	float turf = (1.0 - masks.b) * (1.0 - masks.g) * (1.0 - masks.a) * (1.0 - mountain);
	float earth_field = texture(detail_tex, xz * 0.017 + vec2(0.83, 0.41)).r + (wash_fine - 0.5) * 0.14;
	float blades = luma(texture(grass_tex, xz * 1.3).rgb);
	
	// Slow light and dark drift, six to ten tiles across.
	float sweep = texture(detail_tex, xz * 0.009 + vec2(0.44, 0.08)).r;
	albedo *= mix(1.0, mix(0.92, 1.08, smoothstep(0.3, 0.7, sweep)), turf);
	// Broad two-tone mottling, several tiles across.
	float mottle = texture(detail_tex, xz * 0.031 + vec2(0.71, 0.23)).r;
	albedo *= mix(1.0, mix(0.96, 1.06, smoothstep(0.35, 0.65, mottle)), turf);
	// Living turf: deeper and more saturated than the flat base colour, with
	// darker clumps a fraction of a tile across so open grass is never blank.
	float clump = texture(detail_tex, xz * 0.61 + vec2(0.27, 0.93)).r;
	float clump_fine = texture(detail_tex, xz * 1.7 + vec2(0.58, 0.14)).r;
	vec3 lush = mix(vec3(luma(albedo)), albedo, 0.86) * vec3(0.45, 0.65, 0.35);
	lush *= mix(0.84, 1.1, smoothstep(0.3, 0.72, clump * 0.65 + clump_fine * 0.35));
	// A few broad, soft, darker drifts to an island: meadow, not camouflage.
	float meadow_drift = texture(detail_tex, xz * 0.021 + vec2(0.09, 0.47)).r;
	lush *= mix(0.78, 1.04, smoothstep(0.38, 0.62, meadow_drift));
	albedo = mix(albedo, lush, turf);
	// Turf dries to straw, then gives way to warm tan earth: no hard rim.
	float open_ground = turf * (1.0 - smoothstep(0.4, 0.52, h));
	float dry = smoothstep(0.58, 0.65, earth_field + (wobble - 0.5) * 0.08) * open_ground;
	albedo = mix(albedo, vec3(0.36, 0.34, 0.09) * (0.85 + wash_fine * 0.3), dry * 0.45);
	float bare = smoothstep(0.64, 0.69, earth_field + (wash_fine - 0.5) * 0.12 + (wobble2 - 0.5) * 0.06) * open_ground;
	vec3 earth = mix(vec3(0.56, 0.39, 0.15), vec3(0.64, 0.46, 0.2), wash_fine);
	albedo = mix(albedo, earth, bare * 0.9);

	vec2 reach = vec2(1.0) / world_size;
	float range_near = max(max(texture(mask_tex, xz / world_size + vec2(reach.x, 0.0)).r, texture(mask_tex, xz / world_size - vec2(reach.x, 0.0)).r), max(texture(mask_tex, xz / world_size + vec2(0.0, reach.y)).r, texture(mask_tex, xz / world_size - vec2(0.0, reach.y)).r));
	range_near = smoothstep(0.05, 0.4, max(range_near, masks.r));
	// Chiselled rock: shade each small triangle of a tilted lattice as one
	// flat plane, so faces meet at hard creases like cut stone.
	vec3 soft_n = n;
	if (range_near > 0.01) {
		vec3 flat_n = cell_normal(xz, 0.3);
		vec3 chip_n = cell_normal(xz + vec2(3.7, 1.9), 0.13);
		n = normalize(mix(n, normalize(flat_n + chip_n * 0.45), 0.85 * smoothstep(0.32, 0.45, h)));
	}
	// Rock: scanned stone detail re-toned to warm painted cliffs, darker in
	// the clefts, with strata, grass on the ledges and scree at the foot.
	vec3 tri = pow(abs(n), vec3(4.0));
	tri /= tri.x + tri.y + tri.z;
	vec3 stone_x = texture(rock_tex, vec2(xz.y, h) * 0.55).rgb;
	vec3 stone_y = texture(rock_tex, xz * 0.55).rgb;
	vec3 stone_z = texture(rock_tex, vec2(xz.x, h) * 0.55).rgb;
	float grain = luma(stone_x * tri.x + stone_y * tri.y + stone_z * tri.z);
	// A finer layer so rock holds up close to the camera, and vertical
	// fracture lines down the cliff faces.
	float fine_grain = luma(texture(rock_tex, vec2(xz.y, h) * 2.1).rgb * tri.x + texture(rock_tex, xz * 2.1).rgb * tri.y + texture(rock_tex, vec2(xz.x, h) * 2.1).rgb * tri.z);
	grain = mix(grain, fine_grain, 0.45);
	float crack = texture(detail_tex, vec2(xz.y * 2.6, h * 0.35)).r * tri.x + texture(detail_tex, vec2(xz.x * 2.6, h * 0.35)).r * tri.z + 0.5 * tri.y;
	crack = 0.0;
	// Fine horizontal strata and fracture lines.
	// Fracture lines running down the fall line of the cliffs.
	float beds = smoothstep(0.56, 0.7, texture(detail_tex, xz * 2.7 + vec2(0.0, h * 0.12)).r) * (1.0 - tri.y);
	float strata = sin(h * 9.0 + wobble * 5.0 + wash_fine * 3.0) * 0.5 + 0.5;
	float lit = clamp(0.6 + n.y * 0.16 + (grain - 0.35) * 1.3 + (strata - 0.5) * 0.2 - beds * 0.3, 0.0, 1.0);
	vec3 rock = mix(vec3(0.15, 0.13, 0.12), vec3(0.47, 0.38, 0.3), lit);
	// Three values: warm tan in the sun, grey-brown, deep umber on the far side.
	float sunward = dot(n, normalize(vec3(-0.637, 0.515, 0.573)));
	rock *= mix(vec3(0.5, 0.58, 0.76), vec3(1.08, 1.0, 0.92), smoothstep(0.1, 0.28, sunward));
	float rocky = max(smoothstep(0.24, 0.4, slope) * step(0.3, h) * (1.0 - hill_tile(xz)), mountain * smoothstep(0.45, 0.8, h));
	// The scree thins out raggedly instead of stopping on the tile edge.
	float scree = smoothstep(0.2, 0.6, masks.r + ((wobble - 0.5) * 0.7 + (texture(cell_tex, xz * 1.7).r - 0.5) * 0.4) * smoothstep(0.0, 0.3, masks.r)) * (1.0 - rocky);
	float pebble = texture(cell_tex, xz * 1.7).r;
	albedo = mix(albedo, mix(vec3(0.34, 0.29, 0.22), vec3(0.46, 0.4, 0.31), pebble), scree * 0.9);
	// Bare dirt on the shoulders, so a range never sits on a green mound.
	albedo = mix(albedo, mix(vec3(0.31, 0.26, 0.2), vec3(0.43, 0.37, 0.28), pebble), max(smoothstep(0.03, 0.26, masks.r + ((wobble - 0.5) * 0.5 + (pebble - 0.5) * 0.3) * smoothstep(0.0, 0.2, masks.r)), range_near * smoothstep(0.29, 0.4, h + (wobble - 0.5) * 0.08 + (pebble - 0.5) * 0.04)) * (1.0 - masks.g) * (1.0 - masks.a) * 0.9);
	if (range_near > 0.01) {
		// Painted stone: clefts fall to cool shade, crests catch a pale edge.
		float d = 0.22;
		float around = (surface_height(xz + vec2(d, 0.0)) + surface_height(xz - vec2(d, 0.0)) + surface_height(xz + vec2(0.0, d)) + surface_height(xz - vec2(0.0, d))) * 0.25;
		float cleft = clamp((around - h) * 8.0, 0.0, 1.0);
		float crest_edge = clamp((h - around) * 6.0, 0.0, 1.0);
		rock = mix(rock, vec3(0.09, 0.11, 0.14), cleft * 0.6);
		rock = mix(rock, vec3(0.5, 0.45, 0.39), crest_edge * 0.3);
	}
	albedo = mix(albedo, rock, rocky);
	// A warm bare-earth apron round the range, ragged at its edge, then a
	// pale gravel fan where the cliff meets the ground.
	vec2 muv = (p + 0.5) / world_size;
	float skirt = 0.0;
	for (int k = 0; k < 8; k++) {
		vec2 dir = vec2(cos(float(k) * 0.7854), sin(float(k) * 0.7854)) * reach;
		skirt = max(skirt, max(texture(mask_tex, muv + dir * 1.5).r, texture(mask_tex, muv + dir * 2.6).r * 0.7));
	}
	float apron = smoothstep(0.42, 0.5, skirt + (earth_field - 0.5) * 0.9 + (wobble2 - 0.5) * 0.35 + (pebble - 0.5) * 0.12) * step(0.02, skirt) * (1.0 - masks.a) * (1.0 - masks.g) * (1.0 - rocky) * step(0.02, shape.z);
	// Turf at the foot of a range is dry and dull, never bright lime.
	albedo = mix(albedo, vec3(0.42, 0.44, 0.18), smoothstep(0.02, 0.3, skirt) * (1.0 - masks.a) * (1.0 - rocky) * 0.5);
	albedo = mix(albedo, mix(vec3(0.44, 0.36, 0.23), vec3(0.52, 0.44, 0.3), wash_fine), apron * 0.8);
	float fan = range_near * smoothstep(0.25, 0.33, h + (pebble - 0.5) * 0.06) * (1.0 - smoothstep(0.45, 0.85, h + (wobble - 0.5) * 0.3));
	vec3 gravel = mix(vec3(0.4, 0.34, 0.25), vec3(0.68, 0.6, 0.47), smoothstep(0.3, 0.7, pebble)) * mix(0.85, 1.0, wash_fine);
	// Fans under the gullies, grass tongues between them.
	fan *= smoothstep(0.4, 0.52, texture(detail_tex, xz * 0.31 + vec2(0.2, 0.7)).r + (h - 0.3) * 0.5);
	albedo = mix(albedo, gravel, fan * 0.9);
	float ledge = range_near * smoothstep(0.8, 0.9, soft_n.y) * smoothstep(0.7, 0.9, n.y) * smoothstep(0.4, 0.5, wash + wobble * 0.3) * smoothstep(0.5, 0.9, h);
	albedo = mix(albedo, vec3(0.2, 0.3, 0.09), ledge * 0.7);

	// Snow biome only: no snow caps on temperate mountains.
	float snow = masks.g * smoothstep(0.5, 0.25, slope);
	albedo = mix(albedo, vec3(0.93, 0.95, 0.97), snow);

	// Shore: warm beach, wet rim, pale seabed.
	// As in the web slice: pale scanned sand in low dunes, a broad darker
	// wet band by the water, and grass giving way along a ragged tufted edge.
	float tuft = texture(detail_tex, xz * 0.9 + vec2(0.4, 0.1)).r;
	// The beach is wide in some coves and narrow elsewhere, and grass meets it
	// in firm blotchy clumps.
	float cove = texture(detail_tex, xz * 0.05 + vec2(0.7, 0.2)).r;
	float near_sea = coast_share(xz).r;
	// The wandering edge belongs to the coast only: far inland there is no sand.
	float sand_edge = near_sea + ((cove - 0.5) * 0.34 + (smoothstep(0.35, 0.65, wash_fine) - 0.5) * 0.14 + (wobble - 0.5) * 0.2 + (smoothstep(0.4, 0.6, tuft) - 0.5) * 0.12) * smoothstep(0.56, 0.8, near_sea) * (1.0 - smoothstep(0.9, 0.99, near_sea));
	float sand_w = (1.0 - smoothstep(0.85, 0.865, sand_edge)) * (1.0 - mountain * (0.45 + 0.55 * rocky));
	vec3 scan = mix(texture(beach_tex, xz * 0.7).rgb, texture(beach_tex, xz * 0.19 + 0.3).rgb, 0.4) / vec3(0.283, 0.238, 0.195);
	float dune = texture(detail_tex, vec2(xz.x * 0.11 + xz.y * 0.02, xz.y * 0.035) + 0.3).r;
	float wet = max(1.0 - smoothstep(0.5, 0.6, near_sea + (tuft - 0.5) * 0.04 + (wobble - 0.5) * 0.04), 1.0 - smoothstep(0.006, 0.026, h + (tuft - 0.5) * 0.008));
	// One warm tan family with the bare earth inland, a shade lighter.
	// Grass dries to straw-coloured earth before it gives way to sand.
	albedo = mix(albedo, vec3(0.47, 0.46, 0.2), (1.0 - smoothstep(0.865, 0.885, sand_edge)) * (1.0 - mountain) * 0.35);
	// Turf is drier and duller for a few tiles behind the shore.
	albedo = mix(albedo, vec3(0.45, 0.45, 0.19), (1.0 - smoothstep(0.72, 1.0, coast_share(xz).g)) * (1.0 - mountain) * (1.0 - masks.a) * 0.6);
	float sand_grain = texture(detail_tex, xz * 5.3).r;
	vec3 sand = vec3(0.545, 0.45, 0.2) * (0.95 + 0.1 * smoothstep(0.35, 0.65, mottle)) * (0.94 + 0.12 * smoothstep(0.3, 0.7, texture(detail_tex, xz * 0.21 + vec2(0.15, 0.6)).r)) * (0.93 + 0.14 * dune) * mix(1.0, dot(scan, vec3(0.33)), 0.07) * (0.94 + 0.12 * tuft) * (0.9 + 0.2 * sand_grain) * (0.94 + 0.12 * texture(detail_tex, xz * 14.0).r);
	// Faint drift lines left by the tide, running along the shore.
	sand *= 1.0 - 0.07 * smoothstep(0.75, 0.95, sin(h * 260.0 + dune * 9.0) * 0.5 + 0.5) * (1.0 - smoothstep(0.03, 0.09, h));
	// The same pale blotches as the bare earth inland; palest by the water.
	sand *= 0.93 + 0.16 * smoothstep(0.35, 0.65, wash_fine);
	// Scree and the earth apron warm toward the sand where a range meets the shore.
	albedo = mix(albedo, sand * (0.9 + 0.25 * pebble), (1.0 - smoothstep(0.8, 1.0, sand_edge)) * max(mountain * (1.0 - rocky), apron) * 0.7);
	sand = mix(sand, sand * vec3(0.7, 0.71, 0.72), wet);
	albedo = mix(albedo, sand, sand_w);

	vec3 emission = vec3(0.0);
	// The live game greys its higher hill peaks. A grey reads olive on this
	// look's tan earth, so the peaks keep the ground's hue, a little greyer and darker.
	float peak = smoothstep(0.28, 0.55, hill_h / 0.45);
	albedo = mix(albedo, mix(albedo, vec3(luma(albedo)), 0.3) * 0.82, peak);
	apply_overlays(albedo, emission, xz, h, masks.r, max(max(rocky, max(fan, range_near * smoothstep(0.28, 0.36, h))), smoothstep(0.35, 0.6, masks.a)));
	apply_storm(albedo, emission, xz, length(VERTEX));

	// Stone relief only on rock; ground stays smooth.
	vec3 bump_x = texture(rock_normal_tex, vec2(xz.y, h) * 0.55).rgb * 2.0 - 1.0;
	vec3 bump_y = texture(rock_normal_tex, xz * 0.55).rgb * 2.0 - 1.0;
	vec3 bump_z = texture(rock_normal_tex, vec2(xz.x, h) * 0.55).rgb * 2.0 - 1.0;
	vec3 bump = vec3(bump_y.x * tri.y + bump_z.x * tri.z, 0.0, bump_y.y * tri.y + bump_x.x * tri.x) + vec3(0.0, (bump_x.y * tri.x + bump_z.y * tri.z), 0.0);
	vec3 fine_x = texture(rock_normal_tex, vec2(xz.y, h) * 2.1).rgb * 2.0 - 1.0;
	vec3 fine_y = texture(rock_normal_tex, xz * 2.1).rgb * 2.0 - 1.0;
	vec3 fine_z = texture(rock_normal_tex, vec2(xz.x, h) * 2.1).rgb * 2.0 - 1.0;
	bump += (vec3(fine_y.x * tri.y + fine_z.x * tri.z, 0.0, fine_y.y * tri.y + fine_x.x * tri.x) + vec3(0.0, (fine_x.y * tri.x + fine_z.y * tri.z), 0.0)) * 0.8;
	n = normalize(n + bump * 0.95 * rocky * (1.0 - storm_cover(xz).x));

	// Sand is lit evenly: no dark hollows on a flat beach.
	n = normalize(mix(n, vec3(0.0, 1.0, 0.0), sand_w * 0.75));
	// From far away the storm hides the lie of the land beneath it: unexplored
	// ranges no longer show as lit ridges through the cloud.
	float storm_flat = storm_cover(xz).x * smoothstep(26.0, 62.0, length(VERTEX));
	n = normalize(mix(n, vec3(0.0, 1.0, 0.0), storm_flat));
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);
	ALBEDO = albedo;
	EMISSION = emission;
	ROUGHNESS = 1.0;
	SPECULAR = 0.05;
	AO = mix(mix(1.0, 0.62 + shape.x * 0.38, shape.y) * mix(1.0, 0.85, rocky), 1.0, storm_flat);
}
