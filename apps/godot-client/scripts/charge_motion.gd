class_name ChargeMotion
extends Node
## The cards in motion (client-house-charges-deck-motion.css): each card is
## drawn from a deck below the middle one, face down, then turned over in place
## (`hcd-draw`: 1 s on a first deal, 0.7 s each time the panel opens, cards
## staggered 0.3 s / 0.15 s), then on desktop floats (`hcd-float`: 7 px over
## 5 s, delayed 0.6 s / 1.2 s on every third card) and lifts 12 px under the
## pointer. The flip is a horizontal squash with the card back swapped in. Each
## card is wrapped by ChargeMotion.wrap so the grid still places it.

const DEAL_MS := 1000.0
const DRAW_MS := 700.0
const DECK_SCALE := 0.55
const FLIP_AT := 0.55

static var opened_ms := -1.0e9
static var dealing := false

var _items: Array = []
var _floating := false
var _view_h := 900.0


static func begin(first_deal: bool) -> void:
	opened_ms = Time.get_ticks_msec()
	dealing = first_deal


## `index` of `count` in the hand; `width` of the card (the deck offset of a hand of three).
func wrap(card: Control, index: int, count: int, width: float) -> Control:
	var holder := PanelContainer.new()
	holder.add_theme_stylebox_override("panel", StyleBoxEmpty.new())
	holder.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	holder.add_child(card)
	var back := TextureRect.new()
	back.texture = ChargeArt.back_texture(2)
	back.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	back.stretch_mode = TextureRect.STRETCH_SCALE
	back.mouse_filter = Control.MOUSE_FILTER_IGNORE
	back.visible = false
	holder.add_child(back)
	var dx := 0.0
	if count == 3 and index == 0:
		dx = width + 28.0
	elif count == 3 and index == 2:
		dx = -width - 28.0
	_items.append({"holder": holder, "card": card, "back": back, "index": index, "dx": dx, "lift": 0.0})
	return holder


func setup(view_h: float, floating: bool) -> void:
	_view_h = view_h
	_floating = floating


func _delay(index: int) -> float:
	var step := 0.3 if dealing else 0.15
	return step * index if index >= 1 and index <= 3 else 0.0


func _process(delta: float) -> void:
	var now := (Time.get_ticks_msec() - opened_ms) / 1000.0
	var duration := (DEAL_MS if dealing else DRAW_MS) / 1000.0
	for item: Dictionary in _items:
		var holder: Control = item["holder"]
		if not is_instance_valid(holder):
			continue
		var card: Control = item["card"]
		var back: Control = item["back"]
		var index: int = item["index"]
		var u := clampf((now - _delay(index)) / duration, 0.0, 1.0)
		var e := 1.0 - pow(1.0 - u, 3.0)
		var offset := Vector2.ZERO
		var scale := Vector2.ONE
		var show_back := false
		if u < 1.0:
			if e < FLIP_AT:
				var p := e / FLIP_AT
				offset = Vector2(item["dx"] * (1.0 - p), _view_h * 0.6 * (1.0 - p))
				scale = Vector2.ONE * lerpf(DECK_SCALE, 1.0, p)
				show_back = true
			else:
				var q := (e - FLIP_AT) / (1.0 - FLIP_AT)
				scale = Vector2(absf(cos(PI * (1.0 - q))), 1.0)
				show_back = q < 0.5
		elif _floating:
			var hover := holder.get_global_rect().has_point(holder.get_global_mouse_position())
			item["lift"] = lerpf(item["lift"], 12.0 if hover else 0.0, clampf(delta * 14.0, 0.0, 1.0))
			var phase := fposmod((now - duration - 0.6 * (index % 3)) / 5.0, 1.0) if now - duration > 0.6 * (index % 3) else 0.0
			var bob := 7.0 * (0.5 - 0.5 * cos(TAU * phase)) if not hover else 0.0
			offset = Vector2(0, -bob - item["lift"])
			scale = Vector2.ONE * (1.0 + 0.02 * item["lift"] / 12.0)
		for node: Control in [card, back]:
			node.pivot_offset = holder.size * 0.5
			node.scale = scale
			node.position = offset
		card.visible = not show_back
		back.visible = show_back
