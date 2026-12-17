class_name GalaxyHoldingsOrb
extends Control
## The ringed blue world of the "Your galaxy" overlay (.gx-planet-figure,
## .gx-ring, .gx-orb in client-galaxy-view.ts), drawn rather than styled.


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func _draw() -> void:
	var centre := size * 0.5
	var radius := 66.0
	for glow in 8:
		draw_circle(centre, radius + 23.0 - glow * 2.9, Color(0.22, 0.741, 0.973, 0.5 / 8.0))
	draw_set_transform(centre, deg_to_rad(-12.0), Vector2(1.0, 72.0 / 224.0))
	draw_arc(Vector2.ZERO, 108.0, PI, TAU, 48, Color(0.58, 0.773, 1, 0.55), 9.0, true)
	draw_set_transform(Vector2.ZERO)
	var stops := [Color("062a45"), Color("0d6ab0"), Color("38bdf8"), Color("a9ecff")]
	var reach := [1.0, 0.62, 0.32, 0.08]
	var light := centre + Vector2(-0.4, -0.48) * radius
	for i in stops.size():
		draw_circle(centre.lerp(light, 1.0 - reach[i]), radius * reach[i] + (0.0 if i == 0 else radius * 0.18), stops[i])
	draw_circle(centre + Vector2(-0.4, -0.52) * radius, radius * 0.22, Color(1, 1, 1, 0.28))
	draw_set_transform(centre, deg_to_rad(-12.0), Vector2(1.0, 72.0 / 224.0))
	draw_arc(Vector2.ZERO, 108.0, 0.0, PI, 48, Color(0.22, 0.431, 0.659, 0.32), 9.0, true)
	draw_set_transform(Vector2.ZERO)
