class_name FlowUpdate
extends CanvasLayer
## "Update available" (client-native-update/client-native-update.ts,
## client-native-style.css): shown once at launch on Android and iOS when
## the store holds a newer version. The check itself needs the store's own
## API through a native plugin (`AppUpdate` singleton: Play In-App Updates on
## Android, an App Store lookup on iOS); without it nothing is shown.

const IOS_APP_ID := "6825524099"

var _body: Label
var _store := ""


## Called once at start; quiet when the plugin is absent or says no update.
static func check(host: Node) -> void:
	if OS.get_name() not in ["Android", "iOS"] or not Engine.has_singleton("AppUpdate"):
		return
	var plugin := Engine.get_singleton("AppUpdate")
	if not plugin.has_method("getAppUpdateInfo"):
		return
	var info: Variant = plugin.call("getAppUpdateInfo")
	if info is Dictionary and info.get("updateAvailable") == true:
		var prompt := FlowUpdate.new()
		host.add_child(prompt)
		prompt.present(String(info.get("availableVersionName", "")), plugin)


static func body_text(version: String, store: String) -> String:
	return "A newer version of Border Empires%s is on %s. Update for the latest fixes and features." % [" (version %s)" % version if version != "" else "", store]


func present(version: String, plugin: Object = null) -> void:
	layer = 100
	_store = "the App Store" if OS.get_name() == "iOS" else "Google Play"
	var shade := ColorRect.new()
	shade.color = Color(3 / 255.0, 6 / 255.0, 12 / 255.0, 0.72)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(shade)
	var centre := CenterContainer.new()
	centre.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.add_child(centre)
	var edge := Color(138 / 255.0, 97 / 255.0, 31 / 255.0, 0.7)
	var card := FlowKit.panel(FlowKit.box(Color8(14, 10, 6), edge, 6, 1, 20, 20))
	card.custom_minimum_size.x = minf(360.0, shade.get_viewport_rect().size.x - 48.0)
	centre.add_child(card)
	var column := FlowKit.column(0)
	card.add_child(column)
	column.add_child(FlowKit.pad(FlowKit.text("Update available", FlowKit.spectral_700, 18, Color8(201, 150, 64)), 0, 0, 0, 8))
	_body = FlowKit.wrap(FlowKit.text(body_text(version, _store), FlowKit.spectral, 16, FlowKit.PARCH_300))
	_body.add_theme_constant_override("line_spacing", 3)
	column.add_child(FlowKit.pad(_body, 0, 0, 0, 16))
	var actions := FlowKit.row(10)
	actions.alignment = BoxContainer.ALIGNMENT_END
	for entry: Array in [["Later", false], ["Update", true]]:
		var button := Button.new()
		button.text = entry[0]
		button.custom_minimum_size.y = 44
		button.add_theme_font_override("font", FlowKit.spectral_600 if entry[1] else FlowKit.spectral)
		button.add_theme_font_size_override("font_size", 16)
		var fill := Color8(201, 150, 64) if entry[1] else Color.TRANSPARENT
		for state: String in ["normal", "hover", "pressed", "focus"]:
			button.add_theme_stylebox_override(state, FlowKit.box(fill, fill if entry[1] else edge, 4, 1, 16, 0))
		for key: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
			button.add_theme_color_override(key, Color8(14, 10, 6) if entry[1] else FlowKit.PARCH_300)
		button.pressed.connect(_open_store.bind(plugin) if entry[1] else queue_free)
		actions.add_child(button)
		if entry[1]:
			button.grab_focus.call_deferred()
	column.add_child(actions)


func _open_store(plugin: Object) -> void:
	var opened := false
	if plugin != null and plugin.has_method("openAppStore"):
		opened = plugin.call("openAppStore", IOS_APP_ID) != false
	elif OS.get_name() == "iOS":
		opened = OS.shell_open("itms-apps://apps.apple.com/app/id%s" % IOS_APP_ID) == OK
	if opened:
		queue_free()
	else:
		_body.text = "Could not open %s. Update Border Empires from the store when you can." % _store
