shader_type spatial;
render_mode cull_back, shadows_disabled;
// Survey pylon's small iron ring, tumbling about the horizontal axis at
// 0.0009 rad/ms like the web's ring.rotation.y under rotation.x = PI/2.
// INSTANCE_CUSTOM.x = phase.

uniform vec3 albedo_color : source_color = vec3(0.149, 0.157, 0.18);
uniform float metallic_value = 0.6;
uniform float roughness_value = 0.45;
uniform float ring_height = 0.0;

void vertex() {
	float a = TIME * 0.9 + INSTANCE_CUSTOM.x;
	mat3 spin = mat3(vec3(cos(a), sin(a), 0.0), vec3(-sin(a), cos(a), 0.0), vec3(0.0, 0.0, 1.0));
	vec3 centre = vec3(0.0, ring_height, 0.0);
	VERTEX = spin * (VERTEX - centre) + centre;
	NORMAL = spin * NORMAL;
}

void fragment() {
	ALBEDO = albedo_color;
	METALLIC = metallic_value;
	ROUGHNESS = roughness_value;
}
