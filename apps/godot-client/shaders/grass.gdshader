shader_type spatial;
render_mode cull_disabled;
// Grass blades: coloured from the ground they stand on so they blend into
// the terrain, lighter toward the tip, and swayed by a rolling wind.

uniform sampler2D color_tex : source_color, filter_linear, repeat_enable;
uniform sampler2D detail_tex : filter_linear_mipmap, repeat_enable;
uniform vec2 world_size = vec2(640.0, 320.0);
uniform float fade = 1.0;

// See scripts/world_wrap.gd: xy whole worlds the camera has travelled, zw the world's size.
global uniform vec4 world_wrap;
varying vec3 world_pos;
varying float along;

void vertex() {
	along = COLOR.r;
	vec3 root = (MODEL_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	// Gusts travel across the field; each blade bends more toward its tip.
	float gust = texture(detail_tex, root.xz * 0.05 + vec2(TIME * 0.06, TIME * 0.035)).r;
	float sway = sin(TIME * 2.1 + root.x * 1.7 + root.z * 1.3) * 0.25 + (gust - 0.5) * 1.6;
	VERTEX.y *= fade;
	VERTEX.xz += vec2(0.035, 0.022) * sway * along * along;
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	world_pos.xz += world_wrap.xy;
	NORMAL = normalize(vec3(0.0, 1.0, 0.0) + vec3(0.2, 0.0, 0.12) * sway * along);
}

void fragment() {
	vec3 ground = texture(color_tex, world_pos.xz / world_size).rgb;
	float variety = texture(detail_tex, world_pos.xz * 0.37).r;
	vec3 blade = ground * mix(0.9, 1.5, along) * (0.85 + variety * 0.3);
	blade = mix(blade, blade * vec3(1.15, 1.1, 0.7), along * smoothstep(0.5, 0.8, variety));
	ALBEDO = blade;
	ROUGHNESS = 0.75;
	SPECULAR = 0.15;
	BACKLIGHT = vec3(0.25, 0.3, 0.08) * along;
}
