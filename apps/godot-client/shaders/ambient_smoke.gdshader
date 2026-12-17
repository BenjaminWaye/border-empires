// Village chimney smoke: added over the scene (AdditiveBlending).
shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_back, shadows_disabled;
#include "res://shaders/ambient_smoke.gdshaderinc"
