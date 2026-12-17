// Shared surface height. Mirrors WorldData.height_at in scripts/world_data.gd
// so tile picking and prop placement on the CPU match what is drawn.

global uniform vec4 rock_region;
// The world wraps east-west and north-south, as on the web (wrapX/wrapY):
// world lookups repeat, and the height is one continuous surface across the
// seams. world_wrap (set by scripts/world_wrap.gd): xy the whole worlds the
// camera has travelled, so shaders work in a coordinate that never jumps when
// the camera wraps; zw the world's size.
global uniform vec4 world_wrap;
uniform sampler2D height_tex : filter_linear, repeat_enable;
uniform sampler2D relief_tex : filter_linear, repeat_enable;
// Two-octave noise: its creases make long ridgelines with broad clean faces.
uniform sampler2D smooth_tex : filter_linear, repeat_enable;
// Cell noise: flat-sided pyramids with hard creases, for chiselled rock.
uniform sampler2D facet_tex : filter_linear, repeat_enable;
// Tiles from each point inside a mountain range to the range edge.
uniform sampler2D range_tex : filter_linear, repeat_enable;
// Share of land round each tile (r: near, g: far), for the Diorama coast.
uniform sampler2D coast_tex : filter_linear, repeat_enable;
// Land guard (WorldShore): 1 on land tiles, easing to 0 inside the sea tile beside them.
uniform sampler2D shore_tex : filter_linear, repeat_enable;
uniform vec2 world_size = vec2(640.0, 320.0);
// 1 in the Diorama look: mountains become taller, sharper ridged massifs.
// Mirrored by WorldData.height_at when its diorama_relief is set.
uniform float diorama_relief = 0.0;

float base_height(vec2 xz) {
	vec2 p = xz - 0.5;
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return textureLod(height_tex, (floor(p) + 0.5 + f) / world_size, 0.0).r;
}

// Hill tiles, exactly as the live game builds them: the shape in
// hill_shape.gdshaderinc, sampled on a 10 x 10 grid a tile. That maths is too
// heavy to run a pixel, so Terrain bakes it once into hill_height_tex (ten
// texels a tile, height / HILL_RANGE). Mirrored by WorldData.hill_rise.
// hill_tex bits: 1 hill, 2/4/8/16 hill to the north/south/west/east, 32 built on.
uniform sampler2D hill_tex : filter_nearest, repeat_disable;
uniform sampler2D hill_height_tex : filter_linear_mipmap, repeat_enable, hint_default_black;
// The camera, so far hills are read from a blurred level that the coarser
// ground mesh out there can follow, instead of a lattice of stray peaks.
uniform vec3 hill_view = vec3(0.0);
const float HILL_RANGE = 0.32;

float hill_rise(vec2 xz) {
	float level = clamp(log2(distance(vec3(xz.x - world_wrap.x, 0.0, xz.y - world_wrap.y), hill_view) / 42.0) + 0.6, 0.0, 3.4);
	return textureLod(hill_height_tex, (xz * 10.0 + 0.5) / (world_size * 10.0), level).r * HILL_RANGE;
}

// 1 on a hill tile: its mounds are turf like the ground round them, not rock.
float hill_tile(vec2 xz) {
	return float(int(texelFetch(hill_tex, ivec2(mod(floor(xz), world_size)), 0).r * 255.0 + 0.5) & 1);
}

float relief(vec2 uv) {
	return textureLod(relief_tex, uv, 0.0).r;
}

float facet_relief(vec2 uv) {
	return textureLod(facet_tex, uv, 0.0).r;
}

float smooth_relief(vec2 uv) {
	return textureLod(smooth_tex, uv, 0.0).r;
}

// Ridged multifractal, 0..1: creased noise layered at five sizes, each layer
// strongest on the crests of the one before, so a range breaks into
// sub-peaks, spurs and gullies with knife edges.
float ridged(vec2 p) {
	float total = 0.0;
	float weight = 1.0;
	float amplitude = 0.5;
	float frequency = 0.075;
	for (int octave = 0; octave < 5; octave++) {
		float crease = 1.0 - abs(smooth_relief(p * frequency + vec2(0.21 + float(octave) * 0.37, 0.83 - float(octave) * 0.19)) * 2.0 - 1.0);
		crease *= crease * weight;
		total += crease * amplitude;
		weight = clamp(crease * 2.2, 0.0, 1.0);
		amplitude *= 0.5;
		frequency *= 2.1;
	}
	return total;
}

// Cliff bands: a slope broken into steep steps and narrow ledges.
float cliffs(float m) {
	float t = m * 3.2;
	return mix(m, (floor(t) + smoothstep(0.2, 0.8, fract(t))) / 3.2, 0.25);
}

// The Diorama coast. Mirrors WorldData.shore_cut.
vec2 coast_share_raw(vec2 xz) {
	vec2 c = xz + (vec2(smooth_relief(xz * 0.03 + vec2(0.17, 0.71)), smooth_relief(xz * 0.03 + vec2(0.63, 0.29))) - 0.5) * 1.4 + (vec2(smooth_relief(xz * 0.13 + vec2(0.51, 0.07)), smooth_relief(xz * 0.13 + vec2(0.23, 0.83))) - 0.5) * 0.6;
	return textureLod(coast_tex, c / world_size, 0.0).rg;
}

float shore_cut(vec2 xz, float land_height) {
	vec2 share = coast_share_raw(xz);
	// A wide shallow shelf, then a short decisive drop to the open-sea floor.
	float seabed = -0.04 - 0.26 * (1.0 - smoothstep(0.12, 0.5, share.g)) - 1.4 * pow(1.0 - smoothstep(0.02, 0.14, share.g), 1.2);
	// Land tiles are 100% land: the shore shaping stays in water tiles. Mirrors WorldShore.
	float guard = textureLod(shore_tex, xz / world_size, 0.0).r;
	float land = mix(land_height, max(land_height, 0.03), guard);
	return seabed + (land - seabed) * max(smoothstep(0.3, 0.86, share.r), guard);
}

// x: height, y: ridge (0..1, 1 on crests), z: mountain mask, w: base height.
// `hill_add`: the hill rise to stand on the ground here (0 for the bare ground).
vec4 surface_raw(vec2 xz, float hill_add) {
	float base = base_height(xz);
	float broad = relief(xz * 0.011);
	float mid = relief(xz * 0.047 + vec2(0.37, 0.11));
	float fine = relief(xz * 0.19 + vec2(0.71, 0.53));
	float ridge = 1.0 - abs(mid * 2.0 - 1.0);
	float ridge_fine = 1.0 - abs(fine * 2.0 - 1.0);
	float mountain = smoothstep(0.7, 1.4, base);
	if (diorama_relief > 0.5) {
		// The land as if there were no sea (the height map's second channel,
		// where baked-rock tiles are plain land too); the coast is cut below.
		vec2 gp = xz - 0.5;
		vec2 gf = fract(gp);
		gf = gf * gf * (3.0 - 2.0 * gf);
		float level = textureLod(height_tex, (floor(gp) + 0.5 + gf) / world_size, 0.0).g;
		float h = level + smoothstep(0.06, 0.2, level) * ((broad - 0.5) * 0.24 + (mid - 0.5) * 0.1) + hill_add;
		// Baked rock stands as its own mesh; elsewhere a massif of warped
		// ridge noise rises from scree to crests wherever mountain tiles lie.
		vec2 rc = mod(xz, world_size);
		if (!(rc.x >= rock_region.x && rc.y >= rock_region.y && rc.x < rock_region.z && rc.y < rock_region.w)) {
			vec2 wp = xz + (vec2(smooth_relief(xz * 0.11 + vec2(0.4, 0.4)), smooth_relief(xz * 0.11 + vec2(0.9, 0.1))) - 0.5) * 1.2;
			float inside = textureLod(range_tex, wp / world_size, 0.0).r;
			vec2 q = xz + (vec2(smooth_relief(xz * 0.05 + vec2(0.13, 0.57)), smooth_relief(xz * 0.05 + vec2(0.61, 0.29))) - 0.5) * 2.4;
			float crags = ridged(q);
			float summit = 0.55 + 0.9 * smooth_relief(xz * 0.09 + vec2(0.3, 0.6));
			float depth = (inside + 0.32 * smoothstep(0.0, 0.5, inside)) * summit;
			depth = depth / (1.0 + 0.45 * depth);
			float mass = 3.5 * depth * depth / (depth + 0.1) * (0.38 + 0.8 * crags);
			h = mix(h, 0.22 + (broad - 0.5) * 0.2, smoothstep(0.3, 1.55, level)) + max(mass, 0.0);
		}
		return vec4(shore_cut(xz, h), ridge, mountain, base);
	}
	float land = smoothstep(0.06, 0.2, base);
	float hill = smoothstep(0.25, 0.5, base);
	float h = base;
	h += land * ((broad - 0.5) * 0.24 + (mid - 0.5) * 0.1);
	h += hill * (ridge - 0.45) * 0.4;
	h += mountain * (ridge * ridge * 1.7 + ridge_fine * 0.55 - 0.5);
	h += smoothstep(-0.1, -0.5, base) * (mid - 0.5) * 0.2;
	return vec4(h, ridge, mountain, base);
}

// The last WRAP_BAND tiles before each seam fade the ground's noise into the
// noise just past the start of the world, so the surface meets itself there.
// Mirrored by WorldWrapHeight (scripts/world_wrap_height.gd).
const float WRAP_BAND = 8.0;

vec4 surface_with(vec2 xz, float hill_add) {
	vec2 c = mod(xz, world_size);
	vec2 t = smoothstep(world_size - WRAP_BAND, world_size, c);
	vec4 s = surface_raw(c, hill_add);
	if (t.x > 0.0) s = mix(s, surface_raw(c - vec2(world_size.x, 0.0), hill_add), t.x);
	if (t.y > 0.0) {
		vec4 below = surface_raw(c - vec2(0.0, world_size.y), hill_add);
		if (t.x > 0.0) below = mix(below, surface_raw(c - world_size, hill_add), t.x);
		s = mix(s, below, t.y);
	}
	return s;
}

vec2 coast_share(vec2 xz) {
	vec2 c = mod(xz, world_size);
	vec2 t = smoothstep(world_size - WRAP_BAND, world_size, c);
	vec2 s = coast_share_raw(c);
	if (t.x > 0.0) s = mix(s, coast_share_raw(c - vec2(world_size.x, 0.0)), t.x);
	if (t.y > 0.0) {
		vec2 below = coast_share_raw(c - vec2(0.0, world_size.y));
		if (t.x > 0.0) below = mix(below, coast_share_raw(c - world_size), t.x);
		s = mix(s, below, t.y);
	}
	return s;
}

vec4 surface(vec2 xz) {
	return surface_with(xz, hill_rise(xz));
}

float surface_height(vec2 xz) {
	return surface(xz).x;
}
