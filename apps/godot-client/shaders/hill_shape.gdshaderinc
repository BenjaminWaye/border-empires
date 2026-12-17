// The hill shape itself; used once at startup by hill_bake.gdshader.
// Hill tiles, exactly as the live game builds them (packages/client
// client-map-3d-hill-shape.ts and client-map-3d-hills.ts): a low plateau with
// three mounds inside the tile, a saddle mound on each edge shared with another
// hill tile, fine roughness, all times 0.45, sampled on a 10 x 10 grid a tile
// and joined by flat triangles. Mirrored by WorldData.hill_rise.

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

