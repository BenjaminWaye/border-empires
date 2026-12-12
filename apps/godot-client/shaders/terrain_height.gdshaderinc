// Shared surface height. Mirrors WorldData.height_at in scripts/world_data.gd
// so tile picking and prop placement on the CPU match what is drawn.

uniform sampler2D height_tex : filter_linear, repeat_disable;
uniform sampler2D relief_tex : filter_linear, repeat_enable;
uniform vec2 world_size = vec2(640.0, 320.0);

float base_height(vec2 xz) {
	vec2 p = clamp(xz - 0.5, vec2(0.0), world_size - 1.001);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return textureLod(height_tex, (floor(p) + 0.5 + f) / world_size, 0.0).r;
}

float relief(vec2 uv) {
	return textureLod(relief_tex, uv, 0.0).r;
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
	h += hill * (ridge - 0.45) * 0.4;
	h += mountain * (ridge * ridge * 1.7 + ridge_fine * 0.55 - 0.5);
	h += smoothstep(-0.1, -0.5, base) * (mid - 0.5) * 0.2;
	return vec4(h, ridge, mountain, base);
}

float surface_height(vec2 xz) {
	return surface(xz).x;
}
