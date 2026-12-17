shader_type canvas_item;
// Draws the hill height of every grid node (ten a tile) once, for
// Terrain.bake_hills. One pixel is one node.
uniform sampler2D hill_tex : filter_nearest, repeat_disable;
uniform vec2 world_size = vec2(640.0, 320.0);
const float HILL_RANGE = 0.32;
// AFC pads (client-map-3d-afc-hill-cut.ts): cut to ground within 1.65 tiles of a pad centre, fading back by 1.85. Mirrored by WorldHills.pad_mask.
uniform vec2 pads[48];
uniform int pad_count = 0;

#include "res://shaders/hill_shape.gdshaderinc"

float tile_rise(ivec2 t, ivec2 node, inout float count) {
	if (t.x < 0 || t.y < 0 || t.x >= int(world_size.x) || t.y >= int(world_size.y)) {
		return 0.0;
	}
	int flags = int(texelFetch(hill_tex, t, 0).r * 255.0 + 0.5);
	if ((flags & 1) == 0) {
		return 0.0;
	}
	count += 1.0;
	return hill_shape(t, flags, vec2(node - t * 10) / 10.0 - 0.5);
}

void fragment() {
	ivec2 node = ivec2(FRAGCOORD.xy);
	ivec2 t = node / 10;
	// A node on a tile edge belongs to both tiles. The live game gives each
	// tile its own copy; one shared surface takes the mean of the hill tiles
	// meeting there, or the step between them stands up as a sliver.
	ivec2 back = ivec2(node.x % 10 == 0 ? 1 : 0, node.y % 10 == 0 ? 1 : 0);
	float count = 0.0;
	float rise = tile_rise(t, node, count);
	if (back.x == 1) { rise += tile_rise(t - ivec2(1, 0), node, count); }
	if (back.y == 1) { rise += tile_rise(t - ivec2(0, 1), node, count); }
	if (back.x == 1 && back.y == 1) { rise += tile_rise(t - ivec2(1, 1), node, count); }
	rise /= max(count, 1.0);
	vec2 at = vec2(node) / 10.0;
	for (int i = 0; i < pad_count; i++) {
		vec2 d = at - pads[i];
		d -= round(d / world_size) * world_size;
		rise *= smoothstep(1.65, 1.85, length(d));
	}
	COLOR = vec4(vec3(rise / HILL_RANGE), 1.0);
}
