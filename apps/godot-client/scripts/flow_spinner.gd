class_name FlowSpinner
extends Control
## The web's busy spinner: a faint ring with a lit arc that turns once per
## 0.9 s (.auth-busy-spinner, #map-loading-spinner).

var ring := Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.22)
var arc := Color("c9713f")
var width := 3.0
var _turn := 0.0


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func _process(delta: float) -> void:
	_turn = fmod(_turn + delta / 0.9 * TAU, TAU)
	queue_redraw()


func _draw() -> void:
	var radius := minf(size.x, size.y) * 0.5 - width * 0.5
	draw_arc(size * 0.5, radius, 0.0, TAU, 48, ring, width, true)
	draw_arc(size * 0.5, radius, _turn, _turn + PI * 0.5, 16, arc, width, true)
