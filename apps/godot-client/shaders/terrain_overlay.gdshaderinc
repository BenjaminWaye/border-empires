// Map overlays shared by the stylised and realistic terrain shaders:
// territory dashes and outline, tile grid and the selected-tile ring.
// Requires world_size from terrain_height.gdshaderinc.

uniform sampler2D owner_tex : source_color, filter_nearest, repeat_disable;
uniform vec2 selected_tile = vec2(-10.0, -10.0);
uniform float grid_strength = 0.0;
// 0 when the camera is close, 1 when pulled out: widens borders and
// strengthens the fill so territory stays readable from far away.
uniform float overview = 0.0;

// Owner alpha is the empire id (1..127), plus 128 on garrisoned tiles.
float owner_key(float alpha) {
	return mod(floor(alpha * 255.0 + 0.5), 128.0);
}

float owner_id(vec2 tile) {
	return owner_key(texture(owner_tex, (tile + 0.5) / world_size).a);
}

void apply_overlays(inout vec3 albedo, inout vec3 emission, vec2 xz, float h, float mountain, float rocky) {
	// Territory: diagonal dashes over the owner's land inside a solid outline;
	// garrisoned tiles are filled solid.
	vec2 tile = floor(xz);
	vec2 f = fract(xz);
	vec4 owner = texture(owner_tex, (tile + 0.5) / world_size);
	float land_mask = smoothstep(0.02, 0.08, h) * (1.0 - smoothstep(0.03, 0.25, mountain));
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
		float hatch = mix(dashes * 0.7, 0.3, overview) * (1.0 - mountain);
		// Garrisoned land is a solid, saturated fill instead of dashes.
		float cover = mix(hatch, 0.62, garrisoned);
		albedo = mix(albedo, mix(tint, owner.rgb, garrisoned), cover * land_mask);
		albedo = mix(albedo, mix(tint, vec3(1.0), 0.45), line * land_mask);
		emission = tint * line * 0.2 * land_mask;
	}

	// Tile grid, faded in by the camera as it zooms close.
	vec2 edge = min(f, 1.0 - f);
	float grid = 1.0 - smoothstep(0.0, 0.02, min(edge.x, edge.y));
	albedo = mix(albedo, albedo * 0.8, grid * grid_strength * land_mask * (1.0 - rocky));

	if (tile == selected_tile) {
		float ring = 1.0 - smoothstep(0.04, 0.12, min(edge.x, edge.y));
		float pulse = 0.65 + 0.35 * sin(TIME * 4.0);
		albedo = mix(albedo, vec3(1.0, 0.92, 0.6), 0.12 + ring * 0.8);
		emission += vec3(1.0, 0.85, 0.45) * ring * pulse;
	}
}
