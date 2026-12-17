class_name SocialSettings
extends RefCounted
## The Settings rows that belong to the guide, the tips and the cosmetics
## (the web client's client-hints-settings-ui.ts and client-cosmetics-card.ts),
## drawn with the Settings screen's own card and toggle row.

const SLOT_TITLES := {"musterFlag": "Muster flag", "ancillaries": "Ancillaries"}


## Gameplay page: "Show Hints" with its line, and "Restart guide" once the account has a stored guide.
static func hints(screen: HudScreenBase, body: Control) -> void:
	var state := SocialState.of(screen.session)
	var card: PanelContainer = screen.call("_card")
	var column := FlowKit.column(8)
	card.add_child(column)
	column.add_child(screen.call("_toggle_row", "Show Hints", not state.guide.muted(), func(on: bool) -> void: state.guide.set_muted(not on)))
	var line := FlowKit.text("Tips that explain new things the first time you meet them.", FlowKit.spectral, 12, FlowKit.PARCH_MUTED)
	line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	column.add_child(line)
	if String(state.hints.get("guideStatus", "")) != "":
		var row := FlowKit.row(8)
		var restart := HudKit.button("Restart guide", false)
		restart.pressed.connect(func() -> void:
			state.guide.restart()
			restart.text = "Guide restarted"
			restart.disabled = true)
		row.add_child(restart)
		var offer := state.guide.other_path()
		if offer != "":
			var other := HudKit.button("Guide: %s" % SocialGuide.PATH_TITLES[offer], false)
			other.pressed.connect(func() -> void:
				state.guide.start_path(offer)
				other.disabled = true)
			row.add_child(other)
		column.add_child(row)
	body.add_child(card)


## Settings hub: the looks an account owns beyond the free crests; nothing is drawn when it owns none.
static func cosmetics(screen: HudScreenBase, body: Control) -> void:
	var state := SocialState.of(screen.session)
	if not bool(state.cosmetics.get("loaded", false)):
		if not state.cosmetics.has("asked"):
			state.cosmetics["asked"] = true
			screen.session.send("REQUEST_COSMETICS")
		return
	var owned: Array = state.cosmetics.get("owned", [])
	var selected: Dictionary = state.cosmetics.get("selected", {}) if state.cosmetics.get("selected") is Dictionary else {}
	var rows: Array = []
	for slot: String in SLOT_TITLES:
		var items: Array = (SocialState.data().get("cosmetics", []) as Array).filter(func(entry: Variant) -> bool:
			return entry is Dictionary and String(entry.get("slot", "")) == slot and not bool(entry.get("free", false)) and String(entry.get("id", "")) in owned)
		if items.is_empty():
			continue
		var row := FlowKit.column(4)
		row.add_child(FlowKit.text(SLOT_TITLES[slot], FlowKit.spectral, 13, FlowKit.PARCH_300))
		var options := SocialKit.flow()
		var current := String(selected.get(slot, ""))
		var standard := HudKit.button("Standard", current == "")
		standard.tooltip_text = "The standard look"
		standard.pressed.connect(func() -> void: screen.session.send("SET_COSMETIC", {"slot": slot, "cosmeticId": null}))
		options.add_child(standard)
		for entry: Dictionary in items:
			var cosmetic_id := String(entry["id"])
			var option := HudKit.button(String(entry.get("label", "")), current == cosmetic_id)
			option.tooltip_text = String(entry.get("description", ""))
			option.pressed.connect(func() -> void: screen.session.send("SET_COSMETIC", {"slot": slot, "cosmeticId": cosmetic_id}))
			options.add_child(option)
		row.add_child(options)
		rows.append(row)
	if rows.is_empty():
		return
	var card: PanelContainer = screen.call("_card")
	var column := FlowKit.column(8)
	card.add_child(column)
	var lead := FlowKit.text("Cosmetics your account owns. Other Houses see your choice on the map. Looks only: nothing here changes how the game plays.", FlowKit.spectral, 12, FlowKit.PARCH_MUTED)
	lead.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	column.add_child(lead)
	for row: Control in rows:
		column.add_child(row)
	body.add_child(card)
