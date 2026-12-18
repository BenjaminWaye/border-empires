class_name FlowSettingsPages
extends RefCounted
## The Gameplay, Notifications and Diagnostics & Support pages of Settings
## (client-audio/client-audio-settings-ui.ts, client-discovery-tips/client-hints-settings-ui.ts,
## client-auto-settle-prompt/client-auto-settle-settings-ui.ts,
## client-email-notifications/client-email-notifications-settings-ui.ts,
## client-hud/client-hud-debug.ts).

const GARRISON := [
	["Towns", [["towns", "Towns & docks", "Also garrisons the plain tiles around a grown town."]]],
	["Food", [["FARM", "Farm", ""], ["FISH", "Fish", ""]]],
	["Strategic resources", [["TITANIUM", "Titanium", ""], ["UMBRITE", "Umbrite", ""], ["GEMS", "Crystal", ""]]],
	["Luxury resources", [["LUXURY_BIOTA", "Sedative biota", ""], ["PRECURSOR_SALVAGE", "Precursor salvage", ""]]],
]
const IMPROVE := [["FARM", "Farm", "Hydrogarden"], ["LUXURY_BIOTA", "Sedative biota", "Cultivation Estate"], ["PRECURSOR_SALVAGE", "Precursor salvage", "Reclamation Works"]]
const EMAILS := [
	["allianceRequest", "Fealty Offers", "Someone swears or demands fealty"],
	["allianceBreak", "Oath Breaks", "A liege or sworn House starts breaking its oath with you"],
	["truceOffer", "Truce Offers", "Someone offers your empire a truce"],
	["truceEnding", "Truce Ending", "One of your truces has about an hour left"],
	["attackAlert", "Attacks", "Your empire is attacked"],
	["aetherPurgeAlert", "Aether Purges", "Your empire is hit with an Aether Purge"],
	["aetherHijackAlert", "Tower Hijacks", "Someone starts taking over one of your Aether Towers"],
	["seasonStart", "New Sector Contest", "A new Sector Contest begins"],
	["manpowerFull", "Manpower Full", "Your manpower reaches its cap while you're away"],
	["empireFell", "Empire Fell", "Your empire loses its last territory and gets a new start"],
]
const DISCONNECTS_KEPT := 25


static func gameplay(dialog: FlowSettings, body: Control) -> void:
	var flow := dialog.flow
	var phone := dialog.phone()
	var sound := FlowSettingsKit.card(body)
	var muted := bool(FlowStore.read("audio", "muted", false))
	sound.add_child(FlowSettingsKit.toggle_row("Background Music", "", not muted, func(on: bool) -> void:
		FlowStore.write("audio", "muted", not on)
		flow.audio.apply_settings()
		dialog.refresh()))
	sound.add_child(FlowKit.pad(FlowSettingsKit.slider(roundf(FlowStore.volume() * 100.0), muted, func(value: float) -> void:
		FlowStore.write("audio", "volume", value / 100.0)
		flow.audio.apply_settings()), 0, 2, 0, 4))
	var social := SocialState.of(dialog.session)
	sound.add_child(FlowSettingsKit.toggle_row("Show Hints", "Tips that explain new things the first time you meet them.", not social.guide.muted(), func(on: bool) -> void: social.guide.set_muted(not on)))
	if String(social.hints.get("guideStatus", "")) != "":
		var line := FlowKit.row(8)
		var restart := FlowKit.panel_button("Restart guide", Callable(), 12, 40.0 if phone else 0.0)
		restart.pressed.connect(func() -> void:
			social.guide.restart()
			restart.text = "Guide restarted"
			restart.disabled = true)
		line.add_child(restart)
		var offer := social.guide.other_path()
		if offer != "":
			var other := FlowKit.panel_button("Guide: %s" % SocialGuide.PATH_TITLES[offer], Callable(), 12, 40.0 if phone else 0.0)
			other.pressed.connect(func() -> void:
				social.guide.start_path(offer)
				other.text = "Guide started"
				other.disabled = true)
			line.add_child(other)
		sound.add_child(line)
	var photo := FlowSettingsKit.card(body, 6)
	photo.add_child(FlowSettingsKit.section_title("Photo Mode"))
	photo.add_child(FlowSettingsKit.hint_with_keys("Hides the top bar, minimap and panels for a clean screenshot. Shortcut: [[Ctrl]]+[[P]]. Press [[Esc]] or the on-screen button to bring the HUD back."))
	photo.add_child(FlowSettingsKit.wide_button("Exit Photo Mode" if flow.photo.active else "Enter Photo Mode", func() -> void: flow.photo.toggle(), phone))
	_auto_settle(dialog, body)


static func _auto_settle(dialog: FlowSettings, body: Control) -> void:
	var card := FlowSettingsKit.card(body, 6)
	var stored: Variant = dialog.session.player.get("autoSettle")
	card.add_child(FlowSettingsKit.section_title("Auto-garrison"))
	if not (stored is Dictionary):
		card.add_child(FlowSettingsKit.hint("Loading your auto-garrison choices…"))
		return
	# What the switches show; every change sends the whole set, as the web does.
	var shown := {"improve": {}}
	var send := func() -> void:
		if not dialog.session_ready():
			dialog.flow.toast("Finish sign-in before changing auto-garrison.")
			return
		dialog.session.send("SET_AUTO_SETTLE_PREFS", shown.duplicate(true))
	card.add_child(FlowSettingsKit.hint("Spends manpower to garrison these tiles as soon as they're yours. Off means nothing garrisons until you click."))
	for group: Array in GARRISON:
		card.add_child(FlowKit.pad(FlowKit.text(group[0], FlowKit.spectral, 12, FlowKit.PARCH_MUTED, 0.06, true), 0, 6, 0, 0))
		for entry: Array in group[1]:
			shown[entry[0]] = stored.get(entry[0]) == true
			card.add_child(FlowSettingsKit.toggle_row(entry[1], entry[2], shown[entry[0]], func(on: bool) -> void:
				shown[entry[0]] = on
				send.call()))
	var second := FlowKit.column(6)
	second.add_child(FlowSettingsKit.section_title("Auto-improve"))
	second.add_child(FlowSettingsKit.hint("Builds the resource's improvement on every garrisoned tile of it, now and as you garrison more, whenever you have the tech, coin, manpower and a free slot."))
	var improve: Dictionary = stored.get("improve") if stored.get("improve") is Dictionary else {}
	for entry: Array in IMPROVE:
		shown["improve"][entry[0]] = improve.get(entry[0]) == true
		second.add_child(FlowSettingsKit.toggle_row(entry[1], entry[2], shown["improve"][entry[0]], func(on: bool) -> void:
			shown["improve"][entry[0]] = on
			send.call()))
	card.add_child(second)


static func email_prefs(session: LiveSession) -> Dictionary:
	var stored: Variant = session.player.get("emailNotificationPrefs")
	return stored if stored is Dictionary else {}


## The server's echo of a changed preference (EMAIL_NOTIFICATION_PREFS_SET).
static func take_raw(session: LiveSession, type: String, body: Dictionary) -> void:
	if type == "EMAIL_NOTIFICATION_PREFS_SET" and body.get("prefs") is Dictionary:
		var merged := email_prefs(session).duplicate()
		merged.merge(body["prefs"], true)
		session.player["emailNotificationPrefs"] = merged


static func notifications(dialog: FlowSettings, body: Control) -> void:
	var card := FlowSettingsKit.card(body)
	card.add_child(FlowSettingsKit.section_title("Email Notifications"))
	card.add_child(FlowSettingsKit.p("Choose which gameplay emails Border Empires can send to your account's email address."))
	var prefs := email_prefs(dialog.session)
	for entry: Array in EMAILS:
		card.add_child(FlowSettingsKit.check_row(entry[1], entry[2], prefs.get(entry[0], true) != false, func(on: bool) -> void:
			dialog.session.send("SET_EMAIL_NOTIFICATION_PREFS", {"prefs": {entry[0]: on}})))


# -- Diagnostics -----------------------------------------------------------------

static func ws_url(flow: FlowGame) -> String:
	if flow == null:
		return String(FlowStore.entry.get("url", FlowStore.chosen_server()["url"]))
	var url := String(flow.host.get("_args").get("live", ""))
	return url if url.contains("://") else "ws://127.0.0.1:3101/ws"


static func client_build() -> String:
	var version := String(ProjectSettings.get_setting("application/config/version", ""))
	return version if version != "" else "dev"


## [label, value] rows in the web's order; `masked` hides the uid and email as the panel does.
static func debug_rows(flow: FlowGame, masked: bool) -> Array:
	var session := flow.session
	var init := session.init
	var identity: Dictionary = init.get("runtimeIdentity") if init.get("runtimeIdentity") is Dictionary else {}
	var server_sha := String(init.get("serverBuildSha", ""))
	var build := client_build()
	var uid := flow.auth.uid if flow.auth.uid != "" else "none"
	var email := flow.auth.email.strip_edges() if flow.auth.email.strip_edges() != "" else "none"
	if masked and uid.length() > 6:
		uid = uid.left(6) + "…"
	if masked and email != "none":
		email = "%s***@…" % email.left(1) if email.contains("@") else "***"
	var tiles: Variant = init.get("initialState", {}).get("tiles", []) if init.get("initialState") is Dictionary else []
	var messages: Variant = init.get("supportedMessageTypes", [])
	var name := String(session.player.get("name", ""))
	var provider := "none" if flow.auth.uid == "" else ("anonymous" if flow.auth.guest else "password")
	return [
		["Backend", "gateway"],
		["Bridge", "rewrite-gateway"],
		["Bootstrap", "pending" if init.is_empty() else "rewrite-init"],
		["Accept p95", "n/a"],
		["Season", String(session.season().get("seasonId", "")) if String(session.season().get("seasonId", "")) != "" else "pending"],
		["Runtime", String(identity.get("fingerprint", "")) if String(identity.get("fingerprint", "")) != "" else "pending"],
		["Snapshot", String(identity.get("snapshotLabel", "")) if String(identity.get("snapshotLabel", "")) != "" else "n/a"],
		["Tiles", str((tiles as Array).size() if tiles is Array else 0)],
		["Msgs", str((messages as Array).size() if messages is Array else 0)],
		["Client build", build.left(8)],
		["Server build", (server_sha.left(8) if server_sha != "" else "dev") + (" ⚠ mismatch" if server_sha != "" and not server_sha.begins_with(build) else "")],
		["", ws_url(flow)],
		["Firebase", "border-empires"],
		["UID", uid],
		["Email", email],
		["Providers", provider],
		["Player", "%s · %s" % [session.self_id if session.self_id != "" else "pending", name if name != "" else "pending"]],
		["Render FPS", str(int(round(Engine.get_frames_per_second())))],
		["Zoom", "%d" % int(round(float(flow.host.get("rig").distance)))],
	]


## The text "Copy Debug Info" puts on the clipboard.
static func debug_text(flow: FlowGame) -> String:
	var rows := {}
	for row: Array in debug_rows(flow, false):
		rows[row[0]] = row[1]
	var out := ["Client build %s" % client_build(), "Host %s" % OS.get_name(), "Path /"]
	for key: String in ["Backend", "Bridge", "Bootstrap", "Accept p95", "Season", "Runtime", "Snapshot", "Tiles", "Msgs", "Server build"]:
		out.append("%s %s" % [key, rows[key]])
	out.append("WS %s" % rows[""])
	out.append("Firebase project border-empires")
	out.append("Firebase auth domain border-empires.firebaseapp.com")
	out.append("Auth uid %s" % rows["UID"])
	out.append("Auth email %s" % rows["Email"])
	out.append("Providers %s" % rows["Providers"])
	out.append("Game playerId %s" % (flow.session.self_id if flow.session.self_id != "" else "pending"))
	out.append("Game playerName %s" % String(flow.session.player.get("name", "pending")))
	out.append("Auth ready true")
	out.append("Auth session ready %s" % str(flow.link.state == "initialized").to_lower())
	out.append("Profile setup required %s" % str(flow.session.player.get("profileNeedsSetup") == true).to_lower())
	out.append("Render FPS %s" % rows["Render FPS"])
	out.append("Zoom %s" % rows["Zoom"])
	out.append("UA Godot %s %s %s" % [Engine.get_version_info().get("string", ""), OS.get_name(), OS.get_model_name()])
	return "\n".join(out)


static func diagnostics(dialog: FlowSettings, body: Control) -> void:
	var flow := dialog.flow
	var card := FlowSettingsKit.card(body)
	var box := FlowKit.panel(FlowKit.box(Color(20 / 255.0, 16 / 255.0, 10 / 255.0, 0.75), FlowKit.BRASS_700, 12, 1, 12, 10))
	var lines := FlowKit.column(4)
	box.add_child(lines)
	var rows := debug_rows(flow, true)
	var index := 0
	while index < rows.size():
		var row: Array = rows[index]
		var text := "[color=#bda880]%s[/color]" % row[1] if row[0] == "" else "[color=#d9ad52]%s[/color] %s" % [row[0], row[1]]
		if row[0] == "Tiles":
			index += 1
			text += " · [color=#d9ad52]Msgs[/color] %s" % rows[index][1]
		if row[0] == "Zoom":
			text += " [color=#bda880](camera height)[/color]"
		var label := RichTextLabel.new()
		label.bbcode_enabled = true
		label.fit_content = true
		label.scroll_active = false
		label.autowrap_mode = TextServer.AUTOWRAP_OFF if row[0] == "" else TextServer.AUTOWRAP_WORD_SMART
		label.mouse_filter = Control.MOUSE_FILTER_IGNORE
		label.add_theme_font_override("normal_font", FlowKit.mono)
		label.add_theme_font_size_override("normal_font_size", 11)
		label.add_theme_color_override("default_color", FlowKit.PARCH_300)
		label.clip_contents = true
		label.text = text
		lines.add_child(label)
		index += 1
	var stack := MarginContainer.new()
	stack.add_child(box)
	var copy := Button.new()
	copy.text = "Copy Debug Info"
	copy.focus_mode = Control.FOCUS_NONE
	copy.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	copy.add_theme_font_override("font", FlowKit.mono_bold)
	copy.add_theme_font_size_override("font_size", 11)
	copy.add_theme_color_override("font_color", FlowKit.PARCH_100)
	copy.add_theme_stylebox_override("normal", FlowKit.box(Color(60 / 255.0, 41 / 255.0, 25 / 255.0, 0.85), FlowKit.BRASS_700, 12, 1, 8, 4))
	copy.add_theme_stylebox_override("hover", FlowKit.box(Color(90 / 255.0, 61 / 255.0, 32 / 255.0, 0.9), FlowKit.BRASS_700, 12, 1, 8, 4))
	copy.add_theme_stylebox_override("pressed", FlowKit.box(Color(90 / 255.0, 61 / 255.0, 32 / 255.0, 0.9), FlowKit.BRASS_700, 12, 1, 8, 4))
	copy.size_flags_horizontal = Control.SIZE_SHRINK_END
	copy.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	copy.custom_minimum_size.y = 40 if dialog.phone() else 0
	copy.pressed.connect(func() -> void:
		DisplayServer.clipboard_set(debug_text(flow))
		flow.toast("Debug info copied.", "", "success"))
	stack.add_child(FlowKit.pad(copy, 0, 8, 8, 0))
	card.add_child(stack)
	card.add_child(FlowSettingsKit.wide_button("Download Disconnect History", func() -> void: download_disconnects(flow), dialog.phone()))
	card.add_child(FlowSettingsKit.wide_button("Report Bug", func() -> void: flow.report.open_dialog("bug"), dialog.phone()))
	var suggest := FlowSettingsKit.wide_button("Suggest Improvement", func() -> void: flow.report.open_dialog("suggestion"), dialog.phone())
	var green := FlowGradientBox.make(Color(60 / 255.0, 41 / 255.0, 25 / 255.0, 0.9), Color(28 / 255.0, 20 / 255.0, 12 / 255.0, 0.94), Color(34 / 255.0, 197 / 255.0, 94 / 255.0, 0.4), 4, 10, 8)
	suggest.add_theme_stylebox_override("normal", green)
	card.add_child(suggest)


# -- Disconnect history (client-connection-diagnostics.ts) --------------------------

static func disconnects() -> Array:
	var stored: Variant = FlowStore.read("disconnects", "entries", [])
	return stored if stored is Array else []


static func log_disconnect(kind: String, reason: String, uptime_ms: float) -> void:
	var entries := disconnects().duplicate()
	entries.append({"atMs": int(Time.get_unix_time_from_system() * 1000.0), "kind": kind, "reason": reason, "wasClean": false, "connectionUptimeMs": int(uptime_ms)})
	FlowStore.write("disconnects", "entries", entries.slice(maxi(0, entries.size() - DISCONNECTS_KEPT)))


static func disconnect_report(now_ms: int, random_part: String) -> Dictionary:
	var entries := disconnects()
	var shortest: Variant = null
	for entry: Dictionary in entries:
		if entry.has("connectionUptimeMs") and (shortest == null or int(entry["connectionUptimeMs"]) < int(shortest)):
			shortest = int(entry["connectionUptimeMs"])
	return {
		"incidentId": "disconnects-%s-%s" % [base36(now_ms), random_part],
		"capturedAtMs": now_ms,
		"capturedAtIso": Time.get_datetime_string_from_unix_time(now_ms / 1000, false) + "Z",
		"totalRecorded": entries.size(),
		"abnormalCount": entries.filter(func(entry: Dictionary) -> bool: return entry.get("wasClean") != true).size(),
		"shortestUptimeMs": shortest,
		"recent": entries.slice(maxi(0, entries.size() - 10)),
		"entries": entries,
	}


static func base36(value: int) -> String:
	var digits := "0123456789abcdefghijklmnopqrstuvwxyz"
	var out := ""
	while value > 0:
		out = digits[value % 36] + out
		value /= 36
	return out if out != "" else "0"


## Saves the report where downloads go (the web hands the browser a file).
static func download_disconnects(flow: FlowGame) -> void:
	var random_part := ""
	for i in 6:
		random_part += "0123456789abcdefghijklmnopqrstuvwxyz"[randi() % 36]
	var report := disconnect_report(int(Time.get_unix_time_from_system() * 1000.0), random_part)
	var folder := OS.get_system_dir(OS.SYSTEM_DIR_DOWNLOADS)
	if folder == "" or not DirAccess.dir_exists_absolute(folder):
		folder = OS.get_user_data_dir()
	var path := folder.path_join("border-empires-diagnostics-%s.json" % report["incidentId"])
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		flow.toast("Diagnostics download failed: %s" % error_string(FileAccess.get_open_error()))
		return
	file.store_string(JSON.stringify(report, "  "))
	file.close()
	flow.toast("Saved %s" % path)
