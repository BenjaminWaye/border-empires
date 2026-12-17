class_name FlowErrorGuard
extends Logger
## "Border Empires hit a problem loading" (client-global-error-guard.ts): the
## first script error of a run puts this card over everything, with a Reload
## button. The web listens for uncaught errors on `window`; here the engine's
## logger hands script errors over. On in exported builds, or with
## --error-guard; test and editor runs keep their errors in the console.

static var _shown := false
static var _tree: SceneTree


static func install(tree: SceneTree, args: Dictionary) -> void:
	if _tree != null or not (OS.has_feature("template") or args.has("error-guard")):
		return
	_tree = tree
	OS.add_logger(FlowErrorGuard.new())


func _log_error(_function: String, _file: String, _line: int, code: String, rationale: String, _editor_notify: bool, error_type: int, _script_backtraces: Array[ScriptBacktrace]) -> void:
	if error_type != ERROR_TYPE_SCRIPT or _shown:
		return
	_shown = true
	FlowErrorGuard.present.call_deferred(rationale if rationale != "" else code)


static func present(detail: String) -> void:
	if _tree == null or _tree.root == null:
		return
	var layer := CanvasLayer.new()
	layer.layer = 128
	_tree.root.add_child(layer)
	var shade := ColorRect.new()
	shade.color = Color(8 / 255.0, 10 / 255.0, 16 / 255.0, 0.92)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	layer.add_child(shade)
	var centre := CenterContainer.new()
	centre.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.add_child(centre)
	var style := FlowKit.box(Color("1b1f2a"), Color("3a4256"), 12, 1, 28, 24)
	style.shadow_color = Color(0, 0, 0, 0.5)
	style.shadow_size = 20
	style.shadow_offset = Vector2(0, 12)
	var card := FlowKit.panel(style)
	card.custom_minimum_size.x = minf(420.0, shade.get_viewport_rect().size.x - 32.0)
	centre.add_child(card)
	var column := FlowKit.column(0)
	card.add_child(column)
	var system := SystemFont.new()
	system.font_names = PackedStringArray(["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"])
	var bold := SystemFont.new()
	bold.font_names = system.font_names
	bold.font_weight = 600
	column.add_child(FlowKit.pad(FlowKit.wrap(FlowKit.text("Border Empires hit a problem loading", bold, 18, Color("e7ecf7")), true), 0, 0, 0, 8))
	var copy := FlowKit.wrap(FlowKit.text("Something went wrong while starting the app. This can happen on some browser privacy modes or unstable connections.", system, 13, Color("a9b2c8")), true)
	copy.add_theme_constant_override("line_spacing", 4)
	column.add_child(FlowKit.pad(copy, 0, 0, 0, 16))
	var reload := Button.new()
	reload.text = "Reload"
	reload.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	reload.add_theme_font_override("font", bold)
	reload.add_theme_font_size_override("font_size", 14)
	for state: String in ["normal", "hover", "pressed", "focus"]:
		reload.add_theme_stylebox_override(state, FlowKit.box(Color("5b8def"), Color.TRANSPARENT, 8, 0, 20, 10))
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		reload.add_theme_color_override(key, Color.WHITE)
	reload.pressed.connect(func() -> void:
		_shown = false
		layer.queue_free()
		_tree.reload_current_scene())
	column.add_child(reload)
	# Plain text: the web inserts this unescaped, which is its bug, not a look to copy.
	column.add_child(FlowKit.pad(FlowKit.wrap(FlowKit.text(detail, system, 11, Color("5c6580")), true), 0, 14, 0, 0))
