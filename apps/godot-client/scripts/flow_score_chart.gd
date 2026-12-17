class_name FlowScoreChart
extends Control
## Score over time, one line per empire: the web's 640 x 260 SVG
## (client-season-end-score-graph.ts) with its paddings, five grid lines
## labelled 0 to the top score, and thicker lines for the winner and you.

const BOX := Vector2(640, 260)
const PAD_LEFT := 44.0
const PAD_RIGHT := 16.0
const PAD_TOP := 16.0
const PAD_BOTTOM := 28.0

var series: Array = []
var colors: Array = []
var winner_id := ""
var self_id := ""


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	resized.connect(queue_redraw)


func _draw() -> void:
	var scale := Vector2(size.x / BOX.x, size.y / BOX.y)
	var t_min := INF
	var t_max := -INF
	var top := 0.0
	for entry: Dictionary in series:
		for point: Dictionary in entry["points"]:
			t_min = minf(t_min, float(point.get("t", 0)))
			t_max = maxf(t_max, float(point.get("t", 0)))
			top = maxf(top, float(point.get("score", 0)))
	top = maxf(top, 1.0)
	var span := maxf(t_max - t_min, 1.0)
	var plot := Rect2(PAD_LEFT, PAD_TOP, BOX.x - PAD_LEFT - PAD_RIGHT, BOX.y - PAD_TOP - PAD_BOTTOM)
	for step in 5:
		var y := plot.end.y - plot.size.y * step / 4.0
		draw_line(Vector2(plot.position.x, y) * scale, Vector2(plot.end.x, y) * scale, Color(201 / 255.0, 162 / 255.0, 75 / 255.0, 0.15), 1.0)
		var label := str(int(round(top * step / 4.0)))
		var width := FlowKit.spectral.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, 9).x
		draw_string(FlowKit.spectral, Vector2(38.0 * scale.x - width, y * scale.y + 3.0), label, HORIZONTAL_ALIGNMENT_LEFT, -1, 9, Color(236 / 255.0, 220 / 255.0, 180 / 255.0, 0.45))
	for i in series.size():
		var entry: Dictionary = series[i]
		var id := String(entry.get("playerId", ""))
		var strong := id == winner_id or id == self_id
		var color := Color(colors[i], 1.0 if strong else 0.85)
		var line := PackedVector2Array()
		for point: Dictionary in entry["points"]:
			line.append(Vector2(plot.position.x + (float(point.get("t", 0)) - t_min) / span * plot.size.x, plot.end.y - float(point.get("score", 0)) / top * plot.size.y) * scale)
		if line.size() == 1:
			draw_circle(line[0], 4.0 if strong else 3.0, color)
		else:
			draw_polyline(line, color, 3.0 if strong else 2.0, true)
