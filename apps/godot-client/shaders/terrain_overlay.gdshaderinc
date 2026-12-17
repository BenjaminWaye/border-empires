// Map overlays shared by the stylised and realistic terrain shaders:
// territory dashes and outlines, tile grid and the selected-tile ring.
// Requires world_size from terrain_height.gdshaderinc.

uniform sampler2D owner_tex : source_color, filter_nearest, repeat_enable;
uniform vec2 selected_tile = vec2(-10.0, -10.0);
uniform float grid_strength = 0.0;
// 0 when the camera is close, 1 when pulled out: widens borders and
// strengthens the fill so territory stays readable from far away.
uniform float overview = 0.0;
// 1: the live game's marks. Frontier land is wide diagonal stripes, garrisoned
// land a fill that is vivid at its rim and fades inward, one solid outer line.
uniform float live_marks = 0.0;
// 1: the live game's frontier hatch (frontier_hatch) in the empire's colour,
// garrisoned land a pale pad under a vivid rim.
uniform float dash_marks = 0.0;

// Physical pixels per CSS pixel, so the frontier dashes keep the web's
// on-screen size (terrain.gd sets it from the screen scale).
uniform float hatch_pixel_ratio = 1.0;

// The web's frontier hatch (client-frontier-hatch-pattern.ts,
// DEFAULT_FRONTIER_HATCH): owner-colour diagonal dashes, 0.7 opaque over a 0.1
// wash, that keep about 16 px between stripes on screen. A power-of-two
// ladder from 4 stripe pairs per tile down to one per 4 tiles picks the
// density, crossfading near each step, so zooming out makes them fatter and
// further apart instead of fading away.
const float HATCH_STRIPE = 0.7;
const float HATCH_GAP = 0.1;
const float HATCH_HALF_WIDTH = 0.17;
const float HATCH_DASH_HALF = 0.36;
const float HATCH_SPACING_PX = 16.0;
const float HATCH_MIN_LEVEL = -2.0;
const float HATCH_MAX_LEVEL = 2.0;

float hatch_pattern(vec2 p, float n) {
	float t = (p.x + p.y) * n;
	float m = floor(t + 0.5);
	float aa = fwidth(p.x + p.y) * n * 0.75;
	float stripe = 1.0 - smoothstep(HATCH_HALF_WIDTH - aa, HATCH_HALF_WIDTH + aa, abs(t - m));
	float along = (p.x - p.y) * n / 2.0;
	float aa2 = fwidth(p.x - p.y) * n / 2.0 * 0.75;
	float c2 = abs(fract(along + m * 0.5) - 0.5);
	return stripe * (1.0 - smoothstep(HATCH_DASH_HALF - aa2, HATCH_DASH_HALF + aa2, c2));
}

// Opacity of the frontier hatch at world xz `p`.
float frontier_hatch(vec2 p) {
	float tile_step = max(max(length(dFdx(p)), length(dFdy(p))), 1e-5);
	float px_per_tile = 1.0 / (tile_step * hatch_pixel_ratio);
	float level = clamp(log2(px_per_tile / (HATCH_SPACING_PX * sqrt(2.0))), HATCH_MIN_LEVEL, HATCH_MAX_LEVEL);
	float lo = exp2(floor(level));
	float blend = floor(level) >= HATCH_MAX_LEVEL ? 0.0 : smoothstep(0.6, 1.0, level - floor(level));
	float stripe = mix(hatch_pattern(p, lo), hatch_pattern(p, lo * 2.0), blend);
	float striped = mix(HATCH_GAP, HATCH_STRIPE, stripe);
	float mean = HATCH_GAP + (HATCH_STRIPE - HATCH_GAP) * min(1.0, 2.0 * HATCH_HALF_WIDTH) * min(1.0, 2.0 * HATCH_DASH_HALF);
	return mix(striped, mean, smoothstep(0.2, 0.5, fwidth(p.x + p.y) * lo));
}

// Owner alpha is the empire id (1..127), plus 128 on garrisoned tiles.
float owner_key(float alpha) {
	return mod(floor(alpha * 255.0 + 0.5), 128.0);
}

float owner_id(vec2 tile) {
	return owner_key(texture(owner_tex, (tile + 0.5) / world_size).a);
}

void apply_overlays(inout vec3 albedo, inout vec3 emission, vec2 xz, float h, float mountain, float rocky) {
	// Territory: frontier is diagonal dashes with no outline; garrisoned tiles
	// are filled solid inside a solid outline.
	vec2 tile = floor(xz);
	vec2 f = fract(xz);
	vec4 owner = texture(owner_tex, (tile + 0.5) / world_size);
	// Outside the owner branch: screen derivatives are undefined in control
	// flow that differs between neighbouring pixels.
	float web_hatch = frontier_hatch(xz);
	float land_mask = smoothstep(-0.01, 0.03, h) * (1.0 - smoothstep(0.03, 0.25, mountain));
	if (owner.a > 0.0) {
		float me = owner_key(owner.a);
		float garrisoned = step(0.5, owner.a);
		float d = 1.0;
		if (owner_id(tile + vec2(-1.0, 0.0)) != me) d = min(d, f.x);
		if (owner_id(tile + vec2(1.0, 0.0)) != me) d = min(d, 1.0 - f.x);
		if (owner_id(tile + vec2(0.0, -1.0)) != me) d = min(d, f.y);
		if (owner_id(tile + vec2(0.0, 1.0)) != me) d = min(d, 1.0 - f.y);
		vec3 tint = mix(owner.rgb, vec3(1.0), 0.2);
		float line_width = mix(0.07, 0.3, overview);
		float line = 1.0 - smoothstep(line_width, line_width + 0.03, d);
		// Ownership reads as diagonal dashes, as in the live game; from far
		// out they merge into a light fill.
		float stripe = abs(fract((xz.x + xz.y) * 4.0) - 0.5);
		float dashes = 1.0 - smoothstep(0.07, 0.1, stripe);
		if (dash_marks > 0.5) {
			// The empire's own colour; the dashes are frontier_hatch below.
			line_width = max(mix(0.08, 0.3, overview), fwidth(xz.x) * 3.0);
			line = 1.0 - smoothstep(line_width, line_width + 0.015, d);
			tint = owner.rgb;
		}
		float hatch = mix(dashes * 0.7, 0.3, overview) * (1.0 - mountain);
		if (dash_marks > 0.5) {
			// The live game's frontier: the web hatch at every zoom.
			hatch = web_hatch * (1.0 - mountain) * (1.0 - rocky);
		}
		// Garrisoned ground is a pale worn pad, so buildings read against it.
		float cover = mix(hatch, 0.62, garrisoned);
		if (dash_marks > 0.5) {
			// Garrisoned land: a vivid rim that fades inward, as the live game
			// draws it, so the ground and the buildings stay visible.
			float rim = 1.0;
			if (texture(owner_tex, (tile + vec2(-0.5, 0.5)) / world_size).a < 0.5) rim = min(rim, f.x);
			if (texture(owner_tex, (tile + vec2(1.5, 0.5)) / world_size).a < 0.5) rim = min(rim, 1.0 - f.x);
			if (texture(owner_tex, (tile + vec2(0.5, -0.5)) / world_size).a < 0.5) rim = min(rim, f.y);
			if (texture(owner_tex, (tile + vec2(0.5, 1.5)) / world_size).a < 0.5) rim = min(rim, 1.0 - f.y);
			// A pale worn pad under the garrison, feathered in from its rim.
			albedo = mix(albedo, vec3(0.6, 0.48, 0.27), garrisoned * 0.38 * land_mask * smoothstep(0.05, 0.6, rim + sin(xz.x * 6.3) * sin(xz.y * 5.1) * 0.14 + sin((xz.x + xz.y) * 17.0) * 0.04));
			cover = mix(hatch, mix(0.6, 0.1, smoothstep(0.02, 0.14, rim)), garrisoned);
		}
		if (live_marks > 0.5) {
			float band = step(0.5, fract((xz.x + xz.y) * 2.0));
			float frontier = mix(mix(0.1, 0.5, band), 0.3, overview) * (1.0 - mountain);
			float inward = 1.0;
			if (texture(owner_tex, (tile + vec2(-0.5, 0.5)) / world_size).a < 0.5) inward = min(inward, f.x);
			if (texture(owner_tex, (tile + vec2(1.5, 0.5)) / world_size).a < 0.5) inward = min(inward, 1.0 - f.x);
			if (texture(owner_tex, (tile + vec2(0.5, -0.5)) / world_size).a < 0.5) inward = min(inward, f.y);
			if (texture(owner_tex, (tile + vec2(0.5, 1.5)) / world_size).a < 0.5) inward = min(inward, 1.0 - f.y);
			float held = mix(0.8, 0.38, smoothstep(0.0, 0.9, inward));
			cover = mix(frontier, held, garrisoned);
			tint = owner.rgb;
		}
		// Frontier is dashes only, with no outline (owner, 2026-12-17);
		// garrisoned land keeps its solid outer line.
		line *= garrisoned;
		albedo = mix(albedo, mix(tint, owner.rgb, garrisoned), cover * land_mask);
		albedo = mix(albedo, mix(tint, vec3(1.0), 0.45 * (1.0 - dash_marks)), line * land_mask);
		emission = tint * line * 0.2 * land_mask;
	}

	// Tile grid, faded in by the camera as it zooms close.
	vec2 edge = min(f, 1.0 - f);
	float grid = 1.0 - smoothstep(0.0, 0.02, min(edge.x, edge.y));
	albedo = mix(albedo, albedo * 0.8, grid * grid_strength * land_mask * (1.0 - rocky));

	if (mod(tile, world_size) == selected_tile) {
		float ring = 1.0 - smoothstep(0.04, 0.12, min(edge.x, edge.y));
		float pulse = 0.65 + 0.35 * sin(TIME * 4.0);
		albedo = mix(albedo, vec3(1.0, 0.92, 0.6), 0.12 + ring * 0.8);
		emission += vec3(1.0, 0.85, 0.45) * ring * pulse;
	}
}
