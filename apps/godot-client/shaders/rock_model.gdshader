shader_type spatial;
// Scanned rock models re-toned into the terrain's painted stone palette, so
// crags, boulders and the massif under them read as one material.
uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic;
uniform sampler2D normal_tex : hint_normal, filter_linear_mipmap_anisotropic;

void fragment() {
	vec3 scan = texture(albedo_tex, UV).rgb;
	float lit = smoothstep(0.02, 0.5, dot(scan, vec3(0.299, 0.587, 0.114)));
	ALBEDO = mix(vec3(0.2, 0.15, 0.11), vec3(0.6, 0.49, 0.35), lit);
	NORMAL_MAP = texture(normal_tex, UV).rgb;
	NORMAL_MAP_DEPTH = 1.2;
	ROUGHNESS = 1.0;
	SPECULAR = 0.1;
}
