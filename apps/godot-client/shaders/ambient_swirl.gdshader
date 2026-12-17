// Blackwood canopy swirl (client-map-3d-blackwood-swirl.ts): every 5 s a
// purple spiral rises out of the tile's forest, turning and widening, and
// fades over 1.8 s; each tile has its own phase (INSTANCE_CUSTOM.x, seconds).
// UV.x runs along the spiral for the tapered ends.
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled, shadows_disabled;

uniform float period = 5.0;
uniform float active = 1.8;
uniform float clock_s = 0.0;
varying float alpha_now;
varying float along;

void vertex() {
	float t = mod(clock_s + INSTANCE_CUSTOM.x, period);
	float k = clamp(t / active, 0.0, 1.0);
	float angle = k * 3.0;
	float c = cos(angle);
	float s = sin(angle);
	vec3 p = VERTEX;
	p.xz = mat2(vec2(c, -s), vec2(s, c)) * p.xz * (0.7 + 0.6 * k);
	p.y += k * 0.24;
	VERTEX = p;
	alpha_now = step(t, active) * sin(3.14159 * k);
	along = UV.x;
}

void fragment() {
	float taper = smoothstep(0.0, 0.2, along) * (1.0 - smoothstep(0.75, 1.0, along));
	float a = alpha_now * taper * 0.85;
	if (a < 0.01) {
		discard;
	}
	// The web writes this colour straight to the screen: given as sRGB.
	ALBEDO = pow(vec3(0.66, 0.38, 0.95), vec3(2.2));
	ALPHA = a;
}
