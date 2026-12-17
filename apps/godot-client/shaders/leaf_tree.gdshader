shader_type spatial;
// Diorama look: a tree crown made of camera-facing leaf-cluster cards, lit as
// one smooth rounded crown by the scene's own sun (see scripts/leaf_trees.gd).
// Cards face the sun in the shadow pass and the camera in the colour pass, so
// received shadows would blacken every crown; the crown normal shades it instead.
render_mode cull_disabled, diffuse_lambert_wrap, world_vertex_coords, shadows_disabled, alpha_to_coverage;

uniform sampler2D leaf_tex : filter_linear_mipmap, repeat_disable;
uniform vec3 lit_color = vec3(0.13, 0.25, 0.05);
uniform vec3 shade_color = vec3(0.022, 0.075, 0.035);
uniform vec3 sun_direction = vec3(-0.6, 0.5, 0.6);

// Remembered land (WldFogWash): trees and peaks are multiplied by the web's
// FOGGED_FEATURE_TINT (#9aa4af) where the land is fogged.
uniform sampler2D fogged_tex : hint_default_black, filter_linear, repeat_enable;
uniform float fogged_enabled = 0.0;
uniform vec2 fogged_world = vec2(640.0, 320.0);
const vec3 FOGGED_FEATURE_TINT = vec3(0.323, 0.371, 0.431);
varying vec2 world_xz;
varying vec4 look;
varying float trunk;
varying vec3 crown_normal;

void vertex() {
	vec4 card = CUSTOM0;
	bool is_trunk = card.w > 1.5;
	float tree_scale = length(MODEL_MATRIX[1].xyz);
	vec3 right = normalize(INV_VIEW_MATRIX[0].xyz);
	vec3 up = normalize(INV_VIEW_MATRIX[1].xyz);
	// Each card faces the camera, turned its own amount so no two match.
	vec2 corner = UV - 0.5;
	if (!is_trunk) {
		float cs = cos(card.y);
		float sn = sin(card.y);
		corner = vec2(cs * corner.x - sn * corner.y, sn * corner.x + cs * corner.y);
	}
	vec3 spread = is_trunk ? right * corner.x + vec3(0.0, corner.y, 0.0) : right * corner.x + up * corner.y;
	VERTEX += spread * card.x * tree_scale;
	trunk = is_trunk ? card.y : 0.0;
	// The card bulges a little toward its own edges, so a clump is round too.
	crown_normal = normalize(NORMAL + spread * 0.9);
	look = vec4(UV2.x, card.z, card.w, INSTANCE_CUSTOM.r);
	world_xz = VERTEX.xz;  // world_vertex_coords: already world space
}

void fragment() {
	ROUGHNESS = 1.0;
	SPECULAR = 0.0;
	if (trunk > 0.0) {
		// The trunk: an upright strip, rounded across its width.
		float across = (UV.x - 0.5) / (trunk * 0.5);
		if (abs(across) > 1.0) {
			discard;
		}
		ALBEDO = vec3(0.16, 0.11, 0.07);
		NORMAL = normalize(vec3(across * 0.9, 0.1, sqrt(max(0.0, 1.0 - across * across * 0.8))));
	} else {
		vec4 leaf = texture(leaf_tex, UV);
		// A crisp cut-out edge at any size.
		// A feathered cut-out edge at any size: the leaf clumps keep their
		// scalloped outline however small the card is drawn. Smaller copies of
		// the picture lose cover as they are averaged down, so it is given back.
		float small = clamp(log2(max(fwidth(UV.x) * 128.0, 1.0)), 0.0, 5.0);
		float cut = leaf.r * (1.0 + small * 0.22);
		float cover = clamp((cut - 0.5) / max(fwidth(cut), 0.0001) + 0.5, 0.0, 1.0);
		ALPHA = cover;
		ALPHA_ANTIALIASING_EDGE = 0.5;
		vec3 crown = normalize(crown_normal);
		// Depth inside a clump, a darker skirt, a dark heart, and each card and
		// tree a little its own green.
		vec3 color = lit_color * mix(0.5, 1.18, leaf.g) * mix(0.36, 1.0, smoothstep(0.3, 0.7, look.x)) * (0.88 + 0.24 * look.y);
		color = mix(color, shade_color * 0.75, min(look.z, 1.0));
		color *= mix(vec3(0.66, 0.84, 0.8), vec3(1.2, 1.1, 0.8), look.w);
		// One rounded crown: a warm sunlit side falling to a cool deep shade.
		float facing = dot(crown, normalize(sun_direction)) * 0.5 + 0.5;
		color = mix(mix(color * vec3(0.5, 0.62, 0.72), shade_color, 0.2), color, smoothstep(0.16, 0.5, facing));
		color *= mix(vec3(1.0), vec3(1.3, 1.22, 0.9), smoothstep(0.66, 1.0, facing) * 0.8);
		// The top of every crown catches the sun.
		color *= mix(vec3(1.0), vec3(1.7, 1.62, 1.1), smoothstep(0.15, 0.85, crown.y) * smoothstep(0.45, 0.8, look.x));
		ALBEDO = color;
		NORMAL = normalize((VIEW_MATRIX * vec4(crown, 0.0)).xyz);
		// Sky light reaches the top of a crown, not its underside.
		AO = mix(0.25, 1.0, smoothstep(-0.4, 0.7, crown.y)) * mix(0.6, 1.0, smoothstep(0.3, 0.7, look.x));
		AO_LIGHT_AFFECT = 0.25;
	}
	if (fogged_enabled > 0.5) {
		float f = texture(fogged_tex, world_xz / fogged_world).r;
		ALBEDO *= mix(vec3(1.0), FOGGED_FEATURE_TINT, f);
	}
}
