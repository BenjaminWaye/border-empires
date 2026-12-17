class_name SurveyPins
extends Control
## The town-survey clues' "!" pins on the map (client-map-tip-pins.ts and
## .css, the survey kind): one per clue not yet acknowledged, over its tile.
## 26 px round, a 2 px #6fb8a4 ring on #241812f0, "!" in 800 14 px #d6f2e8,
## a short tail at the tile, a 0 3px 8px #000a shadow, bobbing 3 px every
## 2.4 s. 3D anchor: the tile lifted max(22, size × 1.4), the pin 6 px above
## it. Pins on one tile stand 30 px apart. None in photo mode, none on a tile
## with a waystation Activate card, none while a card or screen would keep
## the tap from opening the clue (OccupationSurvey.pending_reports). A tap
## (with 9 px of slack round the pin) opens the clue's card.

const SIZE := 26.0
const RING := Color("6fb8a4")
const INK := Color("d6f2e8")
const FILL := Color(0x24 / 255.0, 0x18 / 255.0, 0x12 / 255.0, 0xf0 / 255.0)
const FAN_PX := 30.0
const SLACK := 9.0

var cards: FullscreenCards
## report id -> the pin Control.
var _pins := {}


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func _process(_delta: float) -> void:
	var survey := cards.survey
	# The gate closes an open clue card while a screen or dialog covers the map.
	if cards.popup_blocked():
		survey.close_quietly()
	var flow := FlowGame.current
	var reports: Array = [] if flow != null and flow.photo != null and flow.photo.active else survey.pending_reports()
	var covered := {}
	for index: int in cards.toasts.tiles():
		covered[index] = true
	var world := cards.session.world
	var camera: Camera3D = cards.game.host.rig.camera
	var view := get_viewport_rect().size
	var per_tile := {}
	var shown := {}
	var bob := -3.0 * CardEase.ease_in_out(_bob_phase())
	reports = reports.filter(func(report: Dictionary) -> bool: return world != null and not covered.has(world.index_of(int(report["x"]), int(report["y"]))))
	for report: Dictionary in reports:
		var key := "%d,%d" % [int(report["x"]), int(report["y"])]
		per_tile[key] = int(per_tile.get(key, 0)) + 1
	var fanned := {}
	for report: Dictionary in reports:
		var x := int(report["x"])
		var y := int(report["y"])
		var key := "%d,%d" % [x, y]
		var ground := WorldWrap.near(Vector3(x + 0.5, maxf(world.height_at(x + 0.5, y + 0.5), 0.0), y + 0.5))
		if camera.is_position_behind(ground):
			continue
		var at := camera.unproject_position(ground)
		var size := absf(camera.unproject_position(ground + Vector3(1, 0, 0)).x - at.x)
		var order := int(fanned.get(key, 0))
		fanned[key] = order + 1
		var left := at.x + (order - (int(per_tile[key]) - 1) * 0.5) * FAN_PX
		var top := at.y - maxf(22.0, size * 1.4)
		if left < 0.0 or top < 0.0 or left > view.x or top > view.y:
			continue
		var id := String(report["id"])
		shown[id] = true
		var pin: Control = _pins.get(id)
		if pin == null:
			pin = _make(id)
			_pins[id] = pin
		pin.position = Vector2(left - SIZE * 0.5 - SLACK, top - SIZE - 6.0 - SLACK + bob).round()
	for id: String in _pins.keys():
		if not shown.has(id):
			(_pins[id] as Node).queue_free()
			_pins.erase(id)


## map-tip-pin-bob, 2.4 s ease-in-out: 0 → 1 at the half → 0.
func _bob_phase() -> float:
	var t := fmod(Time.get_ticks_msec() / 2400.0, 1.0) * 2.0
	return t if t < 1.0 else 2.0 - t


func _make(id: String) -> Control:
	var pin := Control.new()
	pin.size = Vector2(SIZE + SLACK * 2.0, SIZE + SLACK * 2.0)
	pin.mouse_filter = Control.MOUSE_FILTER_STOP
	pin.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	pin.tooltip_text = ""
	var shadow := CardShadow.make(Color(0, 0, 0, 0xaa / 255.0), 8, 0, Vector2(0, 3), SIZE * 0.5)
	pin.add_child(shadow)
	shadow.fit(Rect2(Vector2(SLACK, SLACK), Vector2(SIZE, SIZE)))
	var face := Control.new()
	face.mouse_filter = Control.MOUSE_FILTER_IGNORE
	face.size = pin.size
	face.draw.connect(_draw_pin.bind(face))
	pin.add_child(face)
	pin.gui_input.connect(func(event: InputEvent) -> void:
		var tap: bool = (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not event.pressed) or (event is InputEventScreenTouch and not event.pressed)
		if tap:
			accept_event()
			cards.survey.open(id))
	add_child(pin)
	cards.hud.blockers.append(pin)
	pin.tree_exiting.connect(func() -> void: cards.hud.blockers.erase(pin))
	return pin


## The pin: the tail (an 8 px square turned 45°, its lower edges ringed)
## behind the 26 px disc and its "!".
func _draw_pin(face: Control) -> void:
	var centre := Vector2(SLACK + SIZE * 0.5, SLACK + SIZE * 0.5)
	var tail := Vector2(centre.x, SLACK + SIZE + 2.0)
	var reach := 4.0 * sqrt(2.0)
	var points := PackedVector2Array([tail + Vector2(0, -reach), tail + Vector2(reach, 0), tail + Vector2(0, reach), tail + Vector2(-reach, 0)])
	face.draw_colored_polygon(points, FILL)
	face.draw_polyline(PackedVector2Array([points[1], points[2], points[3]]), RING, 2.0, true)
	face.draw_circle(centre, SIZE * 0.5, FILL)
	face.draw_arc(centre, SIZE * 0.5 - 1.0, 0.0, TAU, 48, RING, 2.0, true)
	var font := FullscreenCard.font(800)
	var width := font.get_string_size("!", HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x
	face.draw_string(font, Vector2(centre.x - width * 0.5, centre.y + 5.0), "!", HORIZONTAL_ALIGNMENT_LEFT, -1, 14, INK)
