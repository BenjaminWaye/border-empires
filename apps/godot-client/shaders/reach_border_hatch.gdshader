shader_type spatial;
render_mode blend_mix, unshaded, depth_draw_never, cull_disabled, shadows_disabled;
// Incursion hatch (web: client-map-3d-incursion-overlay.ts): diagonal stripes
// alternating the intruder's colour (COLOR) and the reach owner's (CUSTOM0),
// four pairs per tile, anti-aliased; sub-pixel stripes fade to the average.

uniform float opacity = 0.6;
uniform float stripe_pairs = 4.0;
varying vec3 v_mine;

void vertex() {
	v_mine = CUSTOM0.rgb;
}

void fragment() {
	float t = (UV.x + UV.y) * stripe_pairs;
	float tri = abs(fract(t) - 0.5);
	float aa = fwidth(t);
	float theirs_mix = smoothstep(0.25 - aa * 0.75, 0.25 + aa * 0.75, tri);
	vec3 striped = mix(v_mine, COLOR.rgb, theirs_mix);
	ALBEDO = mix(striped, (COLOR.rgb + v_mine) * 0.5, smoothstep(0.2, 0.5, aa));
	ALPHA = opacity;
}
