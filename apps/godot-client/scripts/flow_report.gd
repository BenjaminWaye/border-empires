class_name FlowReport
extends FlowDialog
## "Report a Bug" and "Suggest an Improvement" (client-bug-report/client-bug-report.ts,
## client-bug-report-style.css): a description of up to 1000 characters sent
## with the client's diagnostics to the gateway's /api/bug-reports or
## /api/suggestions.

const MAX_CHARS := 1000
const KINDS := {
	"bug": {"endpoint": "/api/bug-reports", "title": "Report a Bug", "icon": "⚠︎", "placeholder": "What happened? What did you expect?", "submit": "Submit Report", "hint": "Describe what went wrong. Recent client and server logs are attached automatically. Your description may be posted publicly in our issue tracker, so don't include personal details.", "empty": "Please describe the bug.", "done": "Report submitted. Thank you!", "tint": Color(239 / 255.0, 68 / 255.0, 68 / 255.0), "glyph": Color("ff8a8a")},
	"suggestion": {"endpoint": "/api/suggestions", "title": "Suggest an Improvement", "icon": "✦", "placeholder": "What would you like to see added or improved?", "submit": "Submit Suggestion", "hint": "Share an idea to make the game better. Recent client and server logs are attached automatically. Your description may be posted publicly in our issue tracker, so don't include personal details.", "empty": "Please describe your suggestion.", "done": "Suggestion submitted. Thank you!", "tint": Color(34 / 255.0, 197 / 255.0, 94 / 255.0), "glyph": Color("7be0a3")},
}

var kind := "bug"
var _input: TextEdit
var _count: Label
var _status: Label
var _submit: Button
var _fallback: Button
var _last_payload := {}
## Whose token fetches the server's side of the report (set by the owner).
var auth: FlowAuth


func _frame() -> void:
	modal.max_width = 520.0
	modal.margins = [20.0, 20.0]
	var style := FlowKit.panel_box(22, 24, 24)
	style.shadow = Color(0, 0, 0, 0.45)
	style.shadow_size = 40
	style.shadow_offset = Vector2(0, 28)
	modal.build(style, Color(1 / 255.0, 6 / 255.0, 12 / 255.0, 0.72), 14)


func open_dialog(which: String) -> void:
	kind = which if KINDS.has(which) else "bug"
	var spec: Dictionary = KINDS[kind]
	var wide := get_viewport_rect().size.x >= 720.0
	var style := modal.frame.get_theme_stylebox("panel")
	style.content_margin_left = 28 if wide else 24
	style.content_margin_right = 28 if wide else 24
	style.content_margin_top = 28 if wide else 24
	style.content_margin_bottom = 26 if wide else 22
	modal.body.add_theme_constant_override("separation", 16 if wide else 14)
	var body := modal.body
	FlowKit.clear(body)
	var head := FlowKit.row(12)
	var icon := FlowKit.panel(FlowKit.box(Color(spec["tint"], 0.14), Color(spec["tint"], 0.28), 12, 1))
	icon.custom_minimum_size = Vector2(38, 38)
	var glyph := FlowKit.text(spec["icon"], FlowKit.spectral, 18, spec["glyph"])
	glyph.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	glyph.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	icon.add_child(glyph)
	head.add_child(icon)
	var title := FlowKit.text(spec["title"], FlowKit.cinzel, 20, FlowKit.BRASS_100, -0.02)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(title)
	var close := Button.new()
	close.text = "×"
	close.focus_mode = Control.FOCUS_NONE
	close.custom_minimum_size = Vector2(32, 32)
	close.add_theme_font_override("font", FlowKit.spectral)
	close.add_theme_font_size_override("font_size", 20)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		close.add_theme_color_override(key, Color(230 / 255.0, 219 / 255.0, 219 / 255.0, 0.72))
	for state: String in ["normal", "hover", "pressed"]:
		close.add_theme_stylebox_override(state, FlowKit.box(Color(1, 1, 1, 0.05), Color.TRANSPARENT, 16, 0))
	close.pressed.connect(close_dialog)
	head.add_child(close)
	body.add_child(head)
	var hint := FlowKit.wrap(FlowKit.text(spec["hint"], FlowKit.spectral, 14, FlowKit.PARCH_MUTED))
	hint.add_theme_constant_override("line_spacing", 4)
	body.add_child(hint)
	var entry := FlowKit.column(4)
	_input = TextEdit.new()
	_input.placeholder_text = spec["placeholder"]
	_input.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	_input.custom_minimum_size.y = 96
	_input.add_theme_font_override("font", FlowKit.spectral)
	_input.add_theme_font_size_override("font_size", 14)
	_input.add_theme_color_override("font_color", FlowKit.PARCH_100)
	_input.add_theme_color_override("font_placeholder_color", Color(230 / 255.0, 219 / 255.0, 219 / 255.0, 0.4))
	_input.add_theme_stylebox_override("normal", FlowKit.box(Color(20 / 255.0, 16 / 255.0, 10 / 255.0, 0.85), Color("55371f"), 14, 1, 14, 12))
	_input.add_theme_stylebox_override("focus", FlowKit.box(Color(20 / 255.0, 16 / 255.0, 10 / 255.0, 0.85), Color(spec["tint"], 0.55), 14, 1, 14, 12))
	_input.text_changed.connect(func() -> void:
		if _input.text.length() > MAX_CHARS:
			var column := _input.get_caret_column()
			_input.text = _input.text.left(MAX_CHARS)
			_input.set_caret_column(column)
		_count.text = "%d/%d" % [_input.text.length(), MAX_CHARS])
	entry.add_child(_input)
	_count = FlowKit.text("0/%d" % MAX_CHARS, FlowKit.spectral, 12, Color(230 / 255.0, 219 / 255.0, 219 / 255.0, 0.42))
	_count.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	entry.add_child(_count)
	body.add_child(entry)
	var actions := FlowKit.row(10)
	actions.alignment = BoxContainer.ALIGNMENT_END
	actions.add_child(FlowKit.panel_button("Cancel", close_dialog, 12, 36))
	_submit = FlowKit.panel_button(spec["submit"], _send, 12, 36)
	_submit.custom_minimum_size.x = 132
	actions.add_child(_submit)
	body.add_child(actions)
	_status = FlowKit.wrap(FlowKit.text("", FlowKit.spectral, 13, FlowKit.PARCH_MUTED))
	_status.visible = false
	body.add_child(_status)
	_fallback = FlowKit.panel_button("Download diagnostics instead", _save_locally, 12, 36)
	_fallback.visible = false
	body.add_child(_fallback)
	dismissable = true
	_show()
	_input.grab_focus.call_deferred()


func _say(text: String, tone := "busy") -> void:
	_status.visible = text != ""
	_status.text = {"busy": "◌ ", "success": "✓ ", "error": "! "}[tone] + text
	_status.add_theme_color_override("font_color", {"busy": FlowKit.PARCH_MUTED, "success": FlowKit.VERDIGRIS, "error": FlowKit.EMBER_400}[tone])


## What is sent (ReportPayload in client-bug-report.ts).
func payload(description: String, server_bundle: Dictionary) -> Dictionary:
	var rows := {}
	var context := {"connection": "connecting", "authSessionReady": false}
	if flow != null:
		for row: Array in FlowSettingsPages.debug_rows(flow, false):
			rows[row[0] if row[0] != "" else "WS"] = row[1]
		var selected := int(flow.host.get("selected"))
		context = {
			"connection": flow.link.state,
			"authSessionReady": flow.link.state == "initialized",
			"me": session.self_id,
			"meName": String(session.player.get("name", "")),
			"bridgeDebugMode": "rewrite-gateway",
			"bridgeDebugSeasonId": rows["Season"],
			"bridgeDebugRuntimeFingerprint": rows["Runtime"],
			"bridgeDebugServerBuildSha": String(session.init.get("serverBuildSha", "")),
		}
		if selected >= 0 and session.world != null:
			context["selected"] = {"x": selected % session.world.width, "y": selected / session.world.width}
	return {
		"metadata": {
			"generatedAt": Time.get_datetime_string_from_system(true) + "Z",
			"pageUrl": "godot://border-empires",
			"userAgent": "Godot %s %s %s" % [Engine.get_version_info().get("string", ""), OS.get_name(), OS.get_model_name()],
			"wsUrl": FlowSettingsPages.ws_url(flow),
			"serverOrigin": FlowHttp.origin(flow),
			"renderer": "true-3d",
		},
		"description": description.strip_edges().left(MAX_CHARS),
		"clientContext": context,
		"clientEvents": FlowSettingsPages.disconnects().slice(-100),
		"performanceMetrics": {"fps": Engine.get_frames_per_second(), "client": "godot"},
		"serverBundle": server_bundle,
		"diagnosticsBundle": {"debug": rows, "disconnects": FlowSettingsPages.disconnect_report(int(Time.get_unix_time_from_system() * 1000.0), "report")},
	}


func _send() -> void:
	var spec: Dictionary = KINDS[kind]
	if _input.text.strip_edges() == "":
		_say(spec["empty"], "error")
		_input.grab_focus()
		return
	_submit.disabled = true
	_submit.text = "Submitting…"
	dismissable = false
	_say("Gathering logs…")
	var bundle := {"ok": false, "error": "No signed-in user; server diagnostics unavailable"}
	if auth != null and FlowStore.entry.get("mode", "args") in ["account", "guest"]:
		var token := await auth.token_for_server()
		if token != "":
			var got := await FlowHttp.json(self, HTTPClient.METHOD_GET, FlowHttp.origin(flow) + "/api/player/sync-diagnostics", token, null, 4.0)
			bundle = {"ok": true, "status": got["status"], "body": got["json"]} if int(got["status"]) == 200 else {"ok": false, "status": got["status"], "error": "HTTP %d" % int(got["status"])}
	_last_payload = payload(_input.text, bundle)
	_say("Sending…")
	var reply := await FlowHttp.json(self, HTTPClient.METHOD_POST, FlowHttp.origin(flow) + String(spec["endpoint"]), "", _last_payload, 10.0)
	dismissable = true
	var body: Variant = reply["json"]
	if int(reply["status"]) == 200 and body is Dictionary and body.get("ok") == true:
		_say(spec["done"], "success")
		await get_tree().create_timer(1.2).timeout
		if is_open:
			close_dialog()
		return
	var why := "unknown error"
	if body is Dictionary and body.get("error") is String:
		why = body["error"]
	elif int(reply["status"]) > 0:
		why = "HTTP %d" % int(reply["status"])
	_say("Failed: %s" % why, "error")
	_submit.disabled = false
	_submit.text = spec["submit"]
	_fallback.visible = true


func _save_locally() -> void:
	var folder := OS.get_system_dir(OS.SYSTEM_DIR_DOWNLOADS)
	if folder == "" or not DirAccess.dir_exists_absolute(folder):
		folder = OS.get_user_data_dir()
	var path := folder.path_join("border-empires-diagnostics-%d.json" % int(Time.get_unix_time_from_system()))
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		_say("Failed: could not write %s" % path, "error")
		return
	file.store_string(JSON.stringify(_last_payload, "  "))
	file.close()
	_say("Saved %s" % path, "success")
