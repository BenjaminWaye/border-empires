class_name OccupationSurveyCard
extends FullscreenCard
## The town-survey clue's card (client-occupation-survey.ts showPopup and
## client-occupation-survey-style.ts): "Town survey completed", "Signs of
## <Resource> nearby", where the signs point, the research hint, and
## "View survey" / "Got it". 440 px wide in the steampunk panel.

const SIGNATURE := {"BLACKWOOD_CANOPY": "Blackwood canopy", "FERROUS_DUST": "Ferrous dust", "REFRACTIVE_GROUND": "Refractive ground"}
static var cinzel_600: FontFile = load("res://fonts/cinzel-latin-600-normal.woff2")

var survey: OccupationSurvey
var report := {}
var _quiet := false


static func make(owner: OccupationSurvey, clue: Dictionary) -> OccupationSurveyCard:
	var card := OccupationSurveyCard.new()
	card.survey = owner
	card.report = clue
	return card


func _build() -> void:
	max_width = 440.0
	dim_closes = false
	backdrop.color = Color(12 / 255.0, 9 / 255.0, 6 / 255.0, 0.72)
	var face := FlowGradientBox.make(Color("2b2015"), Color("14100a"), FlowKit.BRASS_700, 6)
	face.angle_deg = 175.0
	face.inner = Color(244 / 255.0, 223 / 255.0, 166 / 255.0, 0.08)
	for side: int in [SIDE_LEFT, SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM]:
		face.set_content_margin(side, 1)
	modal.add_theme_stylebox_override("panel", face)
	enter = false  # the survey card has no entrance
	use_shadows([CardShadow.make(Color(0, 0, 0, 0.55), 72, 0, Vector2(0, 28), 6)])  # 0 28px 72px rgba(0,0,0,.55)
	var narrow := get_viewport_rect().size.x <= 420.0
	var resource := String(OccupationSurvey.RESOURCE_LABEL.get(String(report.get("resource", "")), ""))
	var stack := VBoxContainer.new()
	stack.add_theme_constant_override("separation", 0)
	stack.add_child(FlowKit.pad(FlowKit.text("Town survey completed", FlowKit.mono_bold, 11, FlowKit.BRASS_300, 0.08, true), 0, 0, 0, 12))
	var title := FlowKit.wrap(FlowKit.text("Signs of %s nearby" % resource, cinzel_600, 24, FlowKit.BRASS_100, 0.01))
	title.add_theme_constant_override("line_spacing", 2)
	stack.add_child(FlowKit.pad(title, 0, 0, 0, 16))
	var detail := "%s %s of this town indicates likely %s-bearing territory." % [SIGNATURE.get(String(report.get("signature", "")), ""), String(report.get("bearing", "")).to_lower(), resource]
	stack.add_child(FlowKit.pad(wrapped(detail, 16, FlowKit.PARCH_100, 400, 1.6), 0, 0, 0, 16))
	stack.add_child(FlowKit.pad(wrapped("Research the resource's Manifest to reveal deposits. Your Chronicle keeps this clue.", 14, FlowKit.PARCH_MUTED, 400, 1.6), 0, 0, 0, 24))
	var actions := HFlowContainer.new()
	actions.add_theme_constant_override("h_separation", 12)
	actions.add_theme_constant_override("v_separation", 12)
	actions.add_child(_button("View survey", true, func() -> void:
		survey.view(report)
		_done_with()))
	actions.add_child(_button("Got it", false, _done_with))
	stack.add_child(actions)
	column.add_child(padded(stack, 20 if narrow else 28, 20 if narrow else 28, 20 if narrow else 28, 20 if narrow else 28))


func _button(label: String, primary: bool, action: Callable) -> Button:
	var button := Button.new()
	button.text = label
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.custom_minimum_size = Vector2(120, 44)
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.add_theme_font_override("font", FlowKit.spectral_600)
	button.add_theme_font_size_override("font_size", 15)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		button.add_theme_color_override(key, FlowKit.PARCH_100)
	var fill := Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.18) if primary else Color(60 / 255.0, 41 / 255.0, 25 / 255.0, 0.5)
	button.add_theme_stylebox_override("normal", FlowKit.box(fill, FlowKit.BRASS_500 if primary else FlowKit.BRASS_700, 6, 1, 16, 10))
	var hover := FlowKit.box(Color(90 / 255.0, 61 / 255.0, 32 / 255.0, 0.65), FlowKit.BRASS_300, 6, 1, 16, 10)
	button.add_theme_stylebox_override("hover", hover)
	button.add_theme_stylebox_override("pressed", hover)
	button.pressed.connect(press(action))
	return button


func _done_with() -> void:
	dismiss()


## Esc and both buttons acknowledge the clue.
func _on_dismiss() -> void:
	if not _quiet:
		survey.acknowledge(report)


## Taken down for the capture card: not acknowledged.
func dismiss_quietly() -> void:
	_quiet = true
	dismiss()
