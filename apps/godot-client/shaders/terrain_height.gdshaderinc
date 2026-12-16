// Shared surface height. Mirrors WorldData.height_at in scripts/world_data.gd
// so tile picking and prop placement on the CPU match what is drawn.

uniform sampler2D height_tex : filter_linear, repeat_disable;
uniform sampler2D relief_tex : filter_linear, repeat_enable;
// Two-octave noise: its creases make long ridgelines with broad clean faces.
uniform sampler2D smooth_tex : filter_linear, repeat_enable;
// Cell noise: flat-sided pyramids with hard creases, for chiselled rock.
uniform sampler2D facet_tex : filter_linear, repeat_enable;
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

float relief(vec2 uv) {
	return textureLod(relief_tex, uv, 0.0).r;
}

float facet_relief(vec2 uv) {
	return textureLod(facet_tex, uv, 0.0).r;
}

float smooth_relief(vec2 uv) {
	return textureLod(smooth_tex, uv, 0.0).r;
}

// Cliff bands: a slope broken into steep steps and narrow ledges.
float cliffs(float m) {
	float t = m * 3.2;
	return mix(m, (floor(t) + smoothstep(0.2, 0.8, fract(t))) / 3.2, 0.6);
}

// x: height, y: ridge (0..1, 1 on crests), z: mountain mask, w: base height.
vec4 surface(vec2 xz) {
	float base = base_height(xz);
	float broad = relief(xz * 0.011);
	float mid = relief(xz * 0.047 + vec2(0.37, 0.11));
	float fine = relief(xz * 0.19 + vec2(0.71, 0.53));
	float ridge = 1.0 - abs(mid * 2.0 - 1.0);
	float ridge_fine = 1.0 - abs(fine * 2.0 - 1.0);
	float land = smoothstep(0.06, 0.2, base);
	float hill = smoothstep(0.25, 0.5, base);
	float mountain = smoothstep(0.7, 1.4, base);
	float h = base;
	h += land * ((broad - 0.5) * 0.24 + (mid - 0.5) * 0.1);
	h += hill * (ridge - 0.45) * mix(0.4, 0.08, diorama_relief);
	if (diorama_relief > 0.5) {
		// A massif instead of a raised slab: the tile step is flattened to a
		// low foot and the height comes from warped ridge noise, so the
		// range rises from scree to crests wherever mountain tiles lie.
		// Sampled through a wobble so the foot never follows the tile square.
		vec2 wp = xz + (vec2(smooth_relief(xz * 0.11 + vec2(0.4, 0.4)), smooth_relief(xz * 0.11 + vec2(0.9, 0.1))) - 0.5) * 1.5;
		float spread = (base_height(wp) + base_height(wp + vec2(0.7, 0.0)) + base_height(wp - vec2(0.7, 0.0)) + base_height(wp + vec2(0.0, 0.7)) + base_height(wp - vec2(0.0, 0.7))) * 0.2;
		float rise = smoothstep(0.25, 1.45, spread);
		// Spurs and gullies: creased smooth noise, bent so no ridge runs straight.
		vec2 q = xz + (vec2(smooth_relief(xz * 0.05 + vec2(0.13, 0.57)), smooth_relief(xz * 0.05 + vec2(0.61, 0.29))) - 0.5) * 2.4;
		float spur = 1.0 - abs(smooth_relief(q * 0.07 + vec2(0.21, 0.83)) * 2.0 - 1.0);
		float rib = 1.0 - abs(smooth_relief(q * 0.21 + vec2(0.67, 0.35)) * 2.0 - 1.0);
		float chip = 1.0 - abs(smooth_relief(q * 0.62 + vec2(0.09, 0.44)) * 2.0 - 1.0);
		float flute = 1.0 - abs(smooth_relief(xz * 1.1 + vec2(0.52, 0.18)) * 2.0 - 1.0);
		// Cliffs: the flank climbs fast from the scree, then breaks into crests.
		float wall = smoothstep(0.02, 0.8, rise);
		float flank = 4.0 * wall * (1.0 - wall);
		float block = smoothstep(0.0, 0.9, 1.0 - facet_relief(q * 0.085 + vec2(0.31, 0.77)));
		float shard = 1.0 - facet_relief(xz * 0.27 + vec2(0.15, 0.48));
		float peak = 0.36 + spur * spur * 0.85 + rib * 0.3 + block * 0.3 + shard * 0.14 + wall * wall * spur * 0.3 + wall * wall * wall * 0.4;
		h = mix(h, 0.22 + (broad - 0.5) * 0.2, smoothstep(0.3, 1.55, base)) + cliffs(wall * peak * 1.1 + flank * ((flute - 0.5) * 0.08 + (shard - 0.5) * 0.16));
	} else {
		h += mountain * (ridge * ridge * 1.7 + ridge_fine * 0.55 - 0.5);
	}
	h += smoothstep(-0.1, -0.5, base) * (mid - 0.5) * 0.2;
	return vec4(h, ridge, mountain, base);
}

float surface_height(vec2 xz) {
	return surface(xz).x;
}
