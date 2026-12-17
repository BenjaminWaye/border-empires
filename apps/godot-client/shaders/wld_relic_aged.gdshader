shader_type spatial;
render_mode cull_disabled;
// Relic masonry (client-relic-overlay/relic-aged-material.ts): the baked vertex
// colours under object-space stain, pitting, moss, oxide and cracks.
uniform vec3 base_color : source_color = vec3(1.0);
uniform float metal = 0.1;
varying vec3 opos;

uint mix_hash(uint h) {
	h ^= h >> 16u;
	h *= 0x7feb352du;
	h ^= h >> 15u;
	h *= 0x846ca68bu;
	h ^= h >> 16u;
	return h;
}
float hash3(vec3 p) {
	uvec3 q = uvec3(ivec3(p));
	return float(mix_hash(q.x * 1597334677u ^ q.y * 3812015801u ^ q.z * 2798796415u) >> 8u) * (1.0 / 16777216.0);
}
float vnoise(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
		mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

void vertex() {
	opos = VERTEX;
}

void fragment() {
	vec3 c = base_color * COLOR.rgb;
	float stain = vnoise(opos * 13.0);
	float pits = vnoise(opos * 105.0);
	c *= mix(0.68, 1.12, stain) * mix(0.83, 1.05, pits);
	float moss = smoothstep(0.52, 0.72, vnoise(opos * 8.0 + 19.0));
	moss *= 1.0 - smoothstep(0.05, 0.85, opos.y);
	c = mix(c, vec3(0.12, 0.16, 0.07), moss * 0.35);
	float oxide = smoothstep(0.59, 0.79, vnoise(opos * 18.0 + 4.0));
	oxide *= 1.0 - smoothstep(0.1, 0.85, opos.y);
	c = mix(c, vec3(0.24, 0.12, 0.055), oxide * 0.37);
	float crack = abs(sin(opos.x * 13.0 + sin(opos.z * 20.0) * 0.3));
	crack = (1.0 - smoothstep(0.015, 0.045, crack)) * smoothstep(0.50, 0.65, stain);
	c *= 1.0 - crack * 0.38;
	ALBEDO = c;
	ROUGHNESS = 0.91;
	METALLIC = metal;
}
