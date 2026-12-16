// Unexplored land and sea in the Diorama look: a charcoal storm lying on the
// real ground, with a brass edge where it meets explored land. Shared by the
// terrain and water shaders. Requires world_size (terrain_height.gdshaderinc).

// r: 1 well inside explored land, falling to 0 a few tiles past its edge.
uniform sampler2D explored_tex : filter_linear, repeat_disable;
uniform sampler2D fog_noise_tex : filter_linear_mipmap, repeat_enable;
uniform float fog_enabled = 0.0;

// x: storm cover 0..1, y: brass edge 0..1.
vec2 storm_cover(vec2 xz) {
	if (fog_enabled < 0.5) return vec2(0.0);
	float wander = texture(fog_noise_tex, xz * 0.05).r + texture(fog_noise_tex, xz * 0.19 + vec2(0.4, 0.7)).r * 0.35;
	float known = texture(explored_tex, xz / world_size).r + (wander - 0.67) * 0.22;
	float cover = 1.0 - smoothstep(0.44, 0.5, known);
	float edge = 1.0 - smoothstep(0.0, 0.02, abs(known - 0.485));
	return vec2(cover, edge);
}

void apply_storm(inout vec3 albedo, inout vec3 emission, vec2 xz) {
	vec2 storm = storm_cover(xz);
	if (storm.x + storm.y <= 0.0) return;
	vec2 drift = vec2(TIME * 0.006, TIME * 0.004);
	float billow = texture(fog_noise_tex, xz * 0.035 + drift).r;
	float wisp = texture(fog_noise_tex, xz * 0.13 - drift * 1.7).r;
	float tone = smoothstep(0.25, 0.8, billow * 0.7 + wisp * 0.3);
	vec3 cloud = mix(vec3(0.008, 0.008, 0.01), vec3(0.05, 0.05, 0.056), tone);
	albedo = mix(albedo, cloud, storm.x);
	emission *= 1.0 - storm.x;
	vec3 brass = vec3(0.66, 0.4, 0.11);
	albedo = mix(albedo, brass * 0.6, storm.y);
	emission += brass * storm.y * 0.55;
}
