// A lit town surface with the web's per-vertex animation (town-animation-
// shaders.ts, applyTownSpin / applyTownSteam): CUSTOM0 = animA, CUSTOM1 = animB
// from the model's sidecar (town_anim.gd). Spinning parts (cogs, hoops, halos,
// crystals, gyros, circling airships) turn about their pivot A.xyz on axis
// B.xyz at A.w rad/s; steam puffs rise from A.xyz, swell and fade on a loop of
// A.w cycles/s offset by B.w. TIME wraps every 3600 s, the web's town clock,
// and every rate is a whole number of cycles per period, so the wrap is seamless.
shader_type spatial;

uniform sampler2D table : filter_nearest;
render_mode cull_back;

uniform float rough = 0.82;
uniform float metal = 0.02;
uniform bool steam = false;
uniform float steam_opacity = 0.6;

varying float fade;

vec3 turn(vec3 v, vec3 axis, float angle) {
	float c = cos(angle);
	float s = sin(angle);
	return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

void vertex() {
	int id = int(UV.x + 0.5);
	vec4 a = texelFetch(table, ivec2(id * 2, 0), 0);
	vec4 b = texelFetch(table, ivec2(id * 2 + 1, 0), 0);
	fade = 1.0;
	if (steam) {
		float cycle = fract(TIME * a.w + b.w);
		VERTEX = a.xyz + (VERTEX - a.xyz) * mix(0.6, 2.4, cycle) + vec3(b.x, b.z, b.y) * cycle;
		fade = smoothstep(0.0, 0.12, cycle) * (1.0 - smoothstep(0.5, 1.0, cycle));
	} else if (a.w != 0.0) {
		vec3 axis = normalize(b.xyz);
		NORMAL = turn(NORMAL, axis, TIME * a.w);
		VERTEX = a.xyz + turn(VERTEX - a.xyz, axis, TIME * a.w);
	}
}

void fragment() {
	ALBEDO = COLOR.rgb;
	ROUGHNESS = rough;
	METALLIC = metal;
	if (steam) {
		ALPHA = steam_opacity * fade;
	}
}
