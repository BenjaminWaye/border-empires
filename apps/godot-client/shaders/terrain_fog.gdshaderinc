// Unexplored land and sea in the Diorama look: a charcoal storm lying on the
// real ground, with the web's brass survey edge and lantern glow where it
// meets explored land. Shared by the
// terrain and water shaders. Requires world_size (terrain_height.gdshaderinc).

// r: 1 well inside explored land, falling to 0 a few tiles past its edge.
uniform sampler2D explored_tex : filter_linear, repeat_enable;
uniform sampler2D fog_noise_tex : filter_linear_mipmap, repeat_enable;
uniform float fog_enabled = 0.0;
// Remembered (fogged) tiles: r is 1 on land the player has seen but no longer
// sees (WldFogWash). The web lays a slate wash over them
// (client-map-3d-fogged-mist/client-map-3d-fog-overlays.ts: FOGGED_WASH at
// FOGGED_WASH_OPACITY, client-unexplored-storm-palette.ts).
uniform sampler2D fogged_tex : filter_linear, repeat_enable;
uniform float fogged_enabled = 0.0;
const vec3 FOGGED_WASH = vec3(0.0685, 0.0887, 0.117);  // #4a5460, linear
const float FOGGED_WASH_OPACITY = 0.55;

// The web's survey edge (client-map-3d-unexplored-storm-shader.ts,
// client-unexplored-storm-palette.ts): the contour sits ~a quarter tile into
// the first unexplored tile, leaving a glimpse of its real ground; on it a
// bright brass line, a darker brass edge just on the storm side, and warm
// lantern light glowing in the storm behind it. Widths follow the screen
// (fwidth), as on the web, so the line stays a few pixels at any zoom.
const float STORM_EDGE_LEVEL = 0.3;
const vec3 STORM_BRASS = vec3(0.686, 0.445, 0.102);       // #d8b25a, linear
const vec3 STORM_BRASS_DARK = vec3(0.155, 0.076, 0.013);  // #6e4e1e
const vec3 STORM_LANTERN = vec3(0.693, 0.235, 0.027);     // #d9852e

// x: storm cover, y: brass line, z: dark brass edge, w: lantern glow; all 0..1.
// Fragment only (fwidth).
vec4 storm_field(vec2 xz) {
	if (fog_enabled < 0.5) return vec4(0.0);
	float wander = texture(fog_noise_tex, xz * 0.05).r + texture(fog_noise_tex, xz * 0.19 + vec2(0.4, 0.7)).r * 0.35;
	float raw = texture(explored_tex, xz / world_size).r;
	float known = raw + (wander - 0.67) * 0.22;
	// d: how far past the contour, in tiles; > 0 under the storm.
	float d = STORM_EDGE_LEVEL - known;
	float sw = clamp(fwidth(known), 0.004, 0.04);
	float cover = smoothstep(-sw, sw, d);
	float rim_half = max(0.012, sw * 1.5);
	float brass = 1.0 - smoothstep(rim_half, rim_half + sw, abs(d));
	float brass_edge = 1.0 - smoothstep(rim_half * 0.6, rim_half * 0.6 + sw, abs(d - rim_half * 1.6));
	// The field is flat past the first unexplored tile's middle, so the glow
	// is cut there (the web's (1 - deep)) instead of tinting the whole storm.
	float lantern = cover * exp(-max(d, 0.0) * 9.0) * smoothstep(0.0, 0.2, raw);
	return vec4(cover, brass, brass_edge, lantern);
}

// x: storm cover 0..1, y: brass edge 0..1.
vec2 storm_cover(vec2 xz) {
	return storm_field(xz).xy;
}

float storm_tone(vec2 at, vec2 drift) {
	// Explicit level: the scale steps with distance, and automatic mip choice
	// would draw a thin ring at every step.
	float billow = textureLod(fog_noise_tex, at * 0.035 + drift, 0.0).r;
	float wisp = textureLod(fog_noise_tex, at * 0.13 - drift * 1.7, 1.0).r;
	return smoothstep(0.25, 0.8, billow * 0.7 + wisp * 0.3);
}

// view_distance: tiles from the camera to this point.
void apply_storm(inout vec3 albedo, inout vec3 emission, vec2 xz, float view_distance) {
	if (fogged_enabled > 0.5) {
		float fogged = texture(fogged_tex, xz / world_size).r * FOGGED_WASH_OPACITY;
		albedo = mix(albedo, FOGGED_WASH, fogged);
		emission *= 1.0 - fogged;
	}
	vec4 storm = storm_field(xz);
	if (storm.x + storm.y + storm.z <= 0.0) return;
	vec2 drift = vec2(TIME * 0.006, TIME * 0.004);
	// The storm keeps the same grain on screen at any zoom: from far away its
	// billows are broad banks, not speckle. Two neighbouring scales are blended
	// so nothing pops while zooming. Distance, not screen derivatives, sets the
	// scale: derivatives change with every slope and would print the relief.
	float level = max(0.0, log2(view_distance * 0.02));
	float coarse = exp2(-floor(level));
	float tone_near = storm_tone(xz * coarse, drift);
	float tone_far = storm_tone(xz * coarse * 0.5, drift);
	float tone = mix(tone_near, tone_far, fract(level));
	// Far out the banks are also flatter, so the storm reads as one dark mass.
	float far = smoothstep(0.4, 3.0, level);
	tone = mix(tone, 0.34, 0.4 * far);
	vec3 cloud = mix(vec3(0.008, 0.008, 0.01), vec3(0.05, 0.05, 0.056), tone);
	// Distance haze would lift the far storm to slate; hold it at charcoal.
	cloud *= mix(vec3(1.0), vec3(0.74, 0.7, 0.62), far);
	albedo = mix(albedo, cloud, storm.x);
	emission *= 1.0 - storm.x;
	// The survey edge is drawn unlit, as on the web: dark edge, brass line,
	// then the lantern light added into the storm behind them.
	float lines = max(storm.y, storm.z * 0.9);
	albedo *= 1.0 - lines;
	emission = mix(emission, STORM_BRASS_DARK, storm.z * 0.9);
	emission = mix(emission, STORM_BRASS, storm.y);
	emission += STORM_LANTERN * storm.w * 0.35;
}
