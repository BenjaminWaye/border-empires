// The town's unlit surfaces (windows, aether, lamp pools): they spin with the
// parts they sit on and breathe like lamplight; a beacon (phase >= 2) blinks
// 0.8 times a second (town-animation-shaders.ts FLICKER). CUSTOM0 / CUSTOM1 as
// in town_anim.gdshader.
shader_type spatial;

uniform sampler2D table : filter_nearest;
render_mode unshaded, cull_back;

uniform float opacity = 1.0;

varying float phase;

vec3 turn(vec3 v, vec3 axis, float angle) {
	float c = cos(angle);
	float s = sin(angle);
	return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

void vertex() {
	int id = int(UV.x + 0.5);
	vec4 a = texelFetch(table, ivec2(id * 2, 0), 0);
	vec4 b = texelFetch(table, ivec2(id * 2 + 1, 0), 0);
	phase = b.w;
	if (a.w != 0.0) {
		VERTEX = a.xyz + turn(VERTEX - a.xyz, normalize(b.xyz), TIME * a.w);
	}
}

void fragment() {
	vec3 colour = COLOR.rgb;
	if (phase >= 2.0) {
		float blink = fract(TIME * 0.8 + phase);
		colour *= 0.12 + 1.5 * (1.0 - smoothstep(0.0, 0.28, blink));
	} else {
		colour *= 0.86 + 0.14 * sin(TIME * 2.1 + phase * 6.2832) * sin(TIME * 0.67 + phase * 17.0);
	}
	ALBEDO = colour;
	ALPHA = opacity;
}
