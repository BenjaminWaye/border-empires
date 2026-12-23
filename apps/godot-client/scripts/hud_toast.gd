class_name HudToast
extends PanelContainer
## The capture card toast (#capture-overlay / #capture-card, style.css): a
## 460px card centred under the bar and bubbles (top 146px on the map, 72px
## over an open screen), its title and ✕, a bar that runs down over the 12 s
## it shows, and the message under it. Its state (`data-state`) colours the
## card and bar: "warn" brass, "error" red, "success" green, "" the plain card.

const SHOWN_MS := 12000

var _title := HudKit.label("", HudKit.body_bold_font, 16, Color(1, 1, 1, 0.94))
var _text := HudKit.label("", HudKit.body_font, 13, Color(0.89, 0.93, 0.97, 0.95))
var _bar := ProgressBar.new()
var _until := 0
## [background top, background bottom, border, bar] per state (style.css #capture-card).
const KINDS := {
	"": [Color(0.518, 0.667, 0.773, 0.42), Color(0.396, 0.525, 0.627, 0.36), Color(0.82, 0.898, 1.0, 0.35), Color(0.012, 0.043, 0.082, 0.72)],
	"warn": [Color(0.404, 0.282, 0.071, 0.68), Color(0.243, 0.161, 0.031, 0.74), Color(1.0, 0.82, 0.4, 0.46), Color(0.94, 0.7, 0.25)],
	"error": [Color(0.443, 0.129, 0.129, 0.72), Color(0.247, 0.067, 0.067, 0.78), Color(1.0, 0.482, 0.482, 0.52), Color(0.88, 0.25, 0.25, 0.97)],
	"success": [Color(0.09, 0.369, 0.192, 0.72), Color(0.043, 0.212, 0.102, 0.78), Color(0.553, 0.914, 0.659, 0.5), Color(0.427, 0.871, 0.565, 0.98)],
}
var _fill: StyleBoxFlat


func _init() -> void:
	visible = false
	mouse_filter = Control.MOUSE_FILTER_STOP
	# #capture-card: radius 24, 14px 18px padding, linear-gradient(145deg, …) (drawn top to bottom).
	var style := FlowGradientBox.make(KINDS["warn"][0], KINDS["warn"][1], KINDS["warn"][2], 24.0, 18.0, 14.0)
	style.shadow_size = 18.0
	style.shadow_offset = Vector2(0, 14)
	add_theme_stylebox_override("panel", style)
	var column := HudKit.column(10)
	var head := HudKit.row(10)
	_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(_title)
	var close := HudKit.plain_button(Color(0.06, 0.11, 0.18, 0.64), Color(0.86, 0.93, 1.0, 0.35), Color(1, 1, 1, 0.6), 0)
	close.text = "✕"
	close.custom_minimum_size = Vector2(30, 30)
	close.pressed.connect(func() -> void: visible = false)
	head.add_child(close)
	column.add_child(head)
	_bar.show_percentage = false
	_bar.custom_minimum_size = Vector2(0, 16)
	_bar.max_value = 1.0
	var back := HudKit.box(Color(0.035, 0.094, 0.157, 0.45), Color(0.79, 0.88, 0.96, 0.28), 0, 8)
	_fill = HudKit.box(Color(0.94, 0.7, 0.25), Color(0.94, 0.7, 0.25), 0, 8)
	_bar.add_theme_stylebox_override("background", back)
	_bar.add_theme_stylebox_override("fill", _fill)
	column.add_child(_bar)
	_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	column.add_child(_text)
	add_child(column)
	# The text only knows its height once it has wrapped to the card's width: fit the card again then.
	minimum_size_changed.connect(func() -> void: size.y = 0.0, CONNECT_DEFERRED)


func show_text(text: String, title := "", kind := "") -> void:
	var colors: Array = KINDS.get(kind if kind != "info" else "", KINDS[""])
	var style: FlowGradientBox = get_theme_stylebox("panel")
	style.top = colors[0]
	style.bottom = colors[1]
	style.border = colors[2]
	style.shadow = Color(colors[1].r * 0.5, colors[1].g * 0.5, colors[1].b * 0.5, 0.36)
	style.emit_changed()
	_fill.bg_color = colors[3]
	_fill.border_color = colors[3]
	_text.text = text
	_title.text = title
	_title.get_parent().visible = true
	_title.visible = title != ""
	visible = text != ""
	_until = Time.get_ticks_msec() + SHOWN_MS


func place(view: Vector2, phone: bool, screen_open: bool, top_inset: float) -> void:
	var width := minf(460.0, view.x - 24.0)
	size = Vector2(width, 0)
	reset_size()
	size.x = width
	var top := 72.0 if (screen_open or view.x < 1100.0) else 146.0
	if phone:
		top = top_inset + 56.0 + 44.0
	position = Vector2((view.x - width) * 0.5, top)


func _process(_delta: float) -> void:
	if not visible:
		return
	var left := _until - Time.get_ticks_msec()
	if left <= 0:
		visible = false
		return
	_bar.value = float(left) / SHOWN_MS
