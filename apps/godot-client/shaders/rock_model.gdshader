shader_type spatial;
// The cliff scans are open shells: drawn from both sides, so seen from behind
// they are rock and not see-through cards.
render_mode cull_disabled;
// Scanned rock models re-toned into the terrain's painted stone palette, so
// crags, boulders and the massif under them read as one material.
uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic;
uniform sampler2D normal_tex : hint_normal, filter_linear_mipmap_anisotropic;
uniform vec3 stone_dark = vec3(0.24, 0.21, 0.18);
uniform vec3 stone_light = vec3(0.6, 0.52, 0.42);
uniform float relief = 0.35;
// Crags on the massif: grass on their level tops, above this height.
// The scan's own crevice shade (red channel), for crags.
uniform sampler2D shade_tex : filter_linear_mipmap_anisotropic;
uniform float shade = 0.0;
// How much of the sky's even light reaches the rock (1 = all). Lower on the
// crags, so a face turned from the sun falls into real shade.
uniform float sky_light = 1.0;
// The scan brightness that maps to stone_dark and to stone_light; set per
// model so two scans of different stone come out the same tone.
uniform float scan_from = 0.0;
uniform float scan_to = 0.3;
// A little of the rock's own colour given back as light, so a side turned
// from the sun is shaded stone and not a black wall.
uniform float fill = 0.0;
uniform float moss = 0.0;
uniform float moss_from = 0.9;

// See scripts/world_wrap.gd: xy whole worlds the camera has travelled, zw the world's size.
global uniform vec4 world_wrap;
varying vec3 world_pos;
varying vec3 world_n;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	world_pos.xz += world_wrap.xy;
	world_n = normalize(MODEL_NORMAL_MATRIX * NORMAL);
}

void fragment() {
	if (!FRONT_FACING) {
		NORMAL = -NORMAL;
	}
	vec3 scan = texture(albedo_tex, UV).rgb;
	float lit = smoothstep(scan_from, scan_to, dot(scan, vec3(0.299, 0.587, 0.114)));
	vec3 paint = mix(stone_dark, stone_light, lit);
	// Bands of cooler grey stone through the warm, so the rock is not one hue.
	float grey = smoothstep(0.3, 0.8, noise(world_pos.xz * 0.8 + world_pos.y * 1.3 + 31.0));
	paint = mix(paint, vec3(dot(paint, vec3(0.299, 0.587, 0.114))) * vec3(0.96, 0.98, 1.02), 0.32 * grey);
	// Ragged patches of grass where the rock lies level, high on the mountain.
	float patch = noise(world_pos.xz * 1.6 + 13.0) * 0.78 + noise(world_pos.xz * 7.0 + 3.0) * 0.17 + noise(world_pos.xz * 29.0) * 0.05;
	float grown = moss * smoothstep(0.0, 0.16, patch - 0.36 + 0.2 * smoothstep(moss_from + 0.4, moss_from + 1.3, world_pos.y) - (1.0 - normalize(world_n).y) * 2.2) * smoothstep(moss_from, moss_from + 0.15, world_pos.y);
	ALBEDO = mix(paint, vec3(0.075, 0.13, 0.04) * (0.6 + 0.7 * lit) * (0.8 + 0.4 * noise(world_pos.xz * 60.0)), grown);
	NORMAL_MAP = texture(normal_tex, UV).rgb;
	NORMAL_MAP_DEPTH = relief * (1.0 - 0.6 * grown);
	if (shade > 0.5) {
		float crevice = texture(shade_tex, UV).r;
		ALBEDO *= mix(0.7, 1.0, smoothstep(0.35, 0.95, crevice));
		AO = crevice * sky_light;
		AO_LIGHT_AFFECT = 0.35;
	} else {
		AO = sky_light;
	}
	EMISSION = ALBEDO * fill;
	ROUGHNESS = 1.0;
	SPECULAR = 0.1;
}
