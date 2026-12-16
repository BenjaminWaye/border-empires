// Shared surface height. Mirrors WorldData.height_at in scripts/world_data.gd
// so tile picking and prop placement on the CPU match what is drawn.

global uniform vec4 rock_region;
uniform sampler2D height_tex : filter_linear, repeat_disable;
uniform sampler2D relief_tex : filter_linear, repeat_enable;
// Two-octave noise: its creases make long ridgelines with broad clean faces.
uniform sampler2D smooth_tex : filter_linear, repeat_enable;
// Cell noise: flat-sided pyramids with hard creases, for chiselled rock.
uniform sampler2D facet_tex : filter_linear, repeat_enable;
// Tiles from each point inside a mountain range to the range edge.
uniform sampler2D range_tex : filter_linear, repeat_disable;
// Share of land round each tile (r: near, g: far), for the Diorama coast.
uniform sampler2D coast_tex : filter_linear, repeat_disable;
uniform vec2 world_size = vec2(640.0, 320.0);
// 1 in the Diorama look: mountains become taller, sharper ridged massifs.
// Mirrored by WorldData.height_at when its diorama_relief is set.
uniform float diorama_relief = 0.0;

float base_height(vec2 xz) {
	vec2 p = clamp(xz - 0.5, vec2(0.0), world_size - 1.001);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return textureLod(height_tex, (floor(p) + 0.5 + f) / world_size, 0.0).r;
}

// Hill tiles, exactly as the live game builds them (packages/client
// client-map-3d-hill-shape.ts and client-map-3d-hills.ts): a low plateau with
// three mounds inside the tile, a saddle mound on each edge shared with another
// hill tile, fine roughness, all times 0.45, sampled on a 10 x 10 grid a tile
// and joined by flat triangles. Mirrored by WorldData.hill_rise.
// hill_tex bits: 1 hill, 2/4/8/16 hill to the north/south/west/east, 32 built on.
uniform sampler2D hill_tex : filter_nearest, repeat_disable;

const vec4 HILL_MOUNDS[9] = {
	vec4(0.0, -0.18, 0.13, 0.28), vec4(0.16, 0.10, 0.12, 0.25), vec4(-0.15, 0.11, 0.12, 0.23),
	vec4(0.05, -0.19, 0.12, 0.25), vec4(0.17, 0.08, 0.13, 0.29), vec4(-0.18, 0.07, 0.12, 0.23),
	vec4(-0.06, -0.17, 0.13, 0.29), vec4(0.14, 0.12, 0.12, 0.23), vec4(-0.16, 0.09, 0.13, 0.26)
};

uint hill_tile_hash(ivec2 t, int salt) {
	return (uint(t.x) * 73856093u) ^ (uint(t.y) * 19349663u) ^ (uint(salt) * 83492791u);
}

float hill_cell(ivec2 c, int seed) {
	return float((uint(c.x) * 374761393u) ^ (uint(c.y) * 668265263u) ^ (uint(seed) * 2246822519u)) / 4294967295.0;
}

float hill_grain(vec2 p, int seed) {
	vec2 g = floor(p);
	vec2 f = p - g;
	f = f * f * (3.0 - 2.0 * f);
	ivec2 c = ivec2(g);
	return mix(mix(hill_cell(c, seed), hill_cell(c + ivec2(1, 0), seed), f.x), mix(hill_cell(c + ivec2(0, 1), seed), hill_cell(c + ivec2(1, 1), seed), f.x), f.y);
}

float hill_mound(vec2 uv, vec2 at, float radius, float weight) {
	float core = radius * 0.35;
	float t = clamp(1.0 - (length(uv - at) - core) / (radius - core), 0.0, 1.0);
	return t * t * (3.0 - 2.0 * t) * weight;
}

float hill_shape(ivec2 t, int flags, vec2 uv) {
	float mounds = 0.0;
	int variant = int(hill_tile_hash(t, 97) % 3u);
	for (int i = 0; i < 3; i++) {
		vec4 m = HILL_MOUNDS[variant * 3 + i];
		int salt = 53 + i * 5;
		vec2 jitter = (vec2(float(hill_tile_hash(t, salt) % 21u), float(hill_tile_hash(t, salt + 1) % 21u)) / 21.0 - 0.5) * 0.08;
		float weight = m.w * (0.85 + float(hill_tile_hash(t, salt + 2) % 21u) / 21.0 * 0.3);
		mounds = max(mounds, hill_mound(uv, m.xy + jitter, m.z, weight));
	}
	if ((flags & 2) != 0) { mounds = max(mounds, hill_mound(uv, vec2(0.0, -0.49), 0.2, 0.34)); }
	if ((flags & 4) != 0) { mounds = max(mounds, hill_mound(uv, vec2(0.0, 0.49), 0.2, 0.34)); }
	if ((flags & 8) != 0) { mounds = max(mounds, hill_mound(uv, vec2(-0.49, 0.0), 0.2, 0.34)); }
	if ((flags & 16) != 0) { mounds = max(mounds, hill_mound(uv, vec2(0.49, 0.0), 0.2, 0.34)); }
	float r = length(uv);
	vec2 cell = (vec2(t) + uv) / 0.22;
	float plateau = 0.0;
	if (r < 0.44) {
		plateau = 0.2 + (hill_grain(cell, 61) - 0.5) * 0.12;
		if (r > 0.32) {
			float k = clamp(1.0 - (r - 0.32) / 0.12, 0.0, 1.0);
			plateau *= k * k * (3.0 - 2.0 * k);
		}
	}
	float rough = 0.0;
	if (r < 0.4) {
		float k = 1.0 - r / 0.4;
		rough = (hill_grain(cell, 79) - 0.5) * 0.08 * k * k * (3.0 - 2.0 * k);
	}
	return max(0.0, plateau + mounds + rough) * 0.45 * ((flags & 32) != 0 ? 0.3 : 1.0);
}

float hill_rise(vec2 xz) {
	ivec2 t = ivec2(floor(xz));
	if (t.x < 0 || t.y < 0 || t.x >= int(world_size.x) || t.y >= int(world_size.y)) {
		return 0.0;
	}
	int flags = int(texelFetch(hill_tex, t, 0).r * 255.0 + 0.5);
	if ((flags & 1) == 0) {
		return 0.0;
	}
	vec2 g = (xz - vec2(t)) * 10.0;
	vec2 c = min(floor(g), vec2(9.0));
	vec2 f = g - c;
	vec2 at = c / 10.0 - 0.5;
	float right = hill_shape(t, flags, at + vec2(0.1, 0.0));
	float below = hill_shape(t, flags, at + vec2(0.0, 0.1));
	if (f.x + f.y < 1.0) {
		float here = hill_shape(t, flags, at);
		return here + (right - here) * f.x + (below - here) * f.y;
	}
	float far = hill_shape(t, flags, at + vec2(0.1, 0.1));
	return far + (below - far) * (1.0 - f.x) + (right - far) * (1.0 - f.y);
}

// 1 on a hill tile: its mounds are turf like the ground round them, not rock.
float hill_tile(vec2 xz) {
	return float(int(texelFetch(hill_tex, clamp(ivec2(floor(xz)), ivec2(0), ivec2(world_size) - 1), 0).r * 255.0 + 0.5) & 1);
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
vec2 coast_share(vec2 xz) {
	vec2 c = xz + (vec2(smooth_relief(xz * 0.03 + vec2(0.17, 0.71)), smooth_relief(xz * 0.03 + vec2(0.63, 0.29))) - 0.5) * 1.4 + (vec2(smooth_relief(xz * 0.13 + vec2(0.51, 0.07)), smooth_relief(xz * 0.13 + vec2(0.23, 0.83))) - 0.5) * 0.6;
	return textureLod(coast_tex, clamp(c, vec2(0.5), world_size - 0.501) / world_size, 0.0).rg;
}

float shore_cut(vec2 xz, float land_height) {
	vec2 share = coast_share(xz);
	// A wide shallow shelf, then a short decisive drop to the open-sea floor.
	float seabed = -0.04 - 0.26 * (1.0 - smoothstep(0.12, 0.5, share.g)) - 1.4 * pow(1.0 - smoothstep(0.02, 0.14, share.g), 1.2);
	return seabed + (land_height - seabed) * smoothstep(0.3, 0.86, share.r);
}

// x: height, y: ridge (0..1, 1 on crests), z: mountain mask, w: base height.
vec4 surface(vec2 xz) {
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
		vec2 gp = clamp(xz - 0.5, vec2(0.0), world_size - 1.001);
		vec2 gf = fract(gp);
		gf = gf * gf * (3.0 - 2.0 * gf);
		float level = textureLod(height_tex, (floor(gp) + 0.5 + gf) / world_size, 0.0).g;
		float h = level + smoothstep(0.06, 0.2, level) * ((broad - 0.5) * 0.24 + (mid - 0.5) * 0.1) + hill_rise(xz);
		// Baked rock stands as its own mesh; elsewhere a massif of warped
		// ridge noise rises from scree to crests wherever mountain tiles lie.
		if (!(xz.x >= rock_region.x && xz.y >= rock_region.y && xz.x < rock_region.z && xz.y < rock_region.w)) {
			vec2 wp = xz + (vec2(smooth_relief(xz * 0.11 + vec2(0.4, 0.4)), smooth_relief(xz * 0.11 + vec2(0.9, 0.1))) - 0.5) * 1.2;
			float inside = textureLod(range_tex, clamp(wp / world_size, vec2(0.0), vec2(1.0)), 0.0).r;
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

float surface_height(vec2 xz) {
	return surface(xz).x;
}
