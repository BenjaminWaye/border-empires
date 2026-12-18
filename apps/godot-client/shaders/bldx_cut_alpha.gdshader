shader_type spatial;
// bldx_cut.gdshader for translucent parts (glass, glow shells).
uniform vec4 base_color : source_color = vec4(1.0);
uniform float roughness_value = 0.8;
uniform float metallic_value = 0.0;
uniform vec3 emission_color : source_color = vec3(0.0);
uniform float emission_energy = 0.0;
uniform mat4 part_xform = mat4(1.0);

varying float v_y;
varying float v_cut;

void vertex() {
	v_y = (part_xform * vec4(VERTEX, 1.0)).y;
	v_cut = INSTANCE_CUSTOM.x;
}

void fragment() {
	if (v_y > v_cut) {
		discard;
	}
	ALBEDO = COLOR.rgb * base_color.rgb;
	ALPHA = base_color.a * COLOR.a;
	ROUGHNESS = roughness_value;
	METALLIC = metallic_value;
	EMISSION = emission_color * emission_energy;
}
