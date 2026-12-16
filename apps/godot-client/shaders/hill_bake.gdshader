shader_type canvas_item;
// Draws the hill height of every grid node (ten a tile) once, for
// Terrain.bake_hills. One pixel is one node.
uniform sampler2D hill_tex : filter_nearest, repeat_disable;
uniform vec2 world_size = vec2(640.0, 320.0);
const float HILL_RANGE = 0.32;

#include "res://shaders/hill_shape.gdshaderinc"

void fragment() {
	ivec2 node = ivec2(FRAGCOORD.xy);
	ivec2 t = node / 10;
	int flags = int(texelFetch(hill_tex, t, 0).r * 255.0 + 0.5);
	float rise = 0.0;
	if ((flags & 1) != 0) {
		rise = hill_shape(t, flags, vec2(node - t * 10) / 10.0 - 0.5);
	}
	COLOR = vec4(vec3(rise / HILL_RANGE), 1.0);
}
