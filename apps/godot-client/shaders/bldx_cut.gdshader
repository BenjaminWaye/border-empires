shader_type spatial;
// Row M34: a building under construction shows only the part of the finished
// model below the current phase's height, exactly the web's district shader
// (district-materials.ts: if (vDistrictHeight > cut) discard). The cut is the
// instance's custom data x, in model-local height (before the instance scale);
// part_xform lifts a part's vertices into that model space. Look as the baked
// glb material: vertex colour times colour, roughness, metallic, emission.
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
	ROUGHNESS = roughness_value;
	METALLIC = metallic_value;
	EMISSION = emission_color * emission_energy;
}
