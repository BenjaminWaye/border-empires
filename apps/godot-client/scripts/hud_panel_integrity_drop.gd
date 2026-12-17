class_name HudPanelIntegrityDrop
extends RefCounted
## The Integrity panel's "Why it fell" card (client-integrity-drop-card.ts):
## what Integrity is, the cause and the fix, with a button to look at the spot
## and, for a garrison shortfall, Garrison Many on your nearest frontier tile
## (client-integrity-garrison-entry.ts openGarrisonManyFromIntegrity).

const WHAT := "Integrity: how compact and garrisoned your land is. It scales income and growth."
## .defense-drop-card { border-color: rgba(255, 84, 84, 0.55) }
const EDGE := Color(1.0, 0.329, 0.329, 0.55)


static func build(panel: HudPanelDock, column: VBoxContainer, notice: Dictionary) -> void:
	if notice.is_empty():
		return
	var card := panel.card_box()
	var face: Variant = card.get_meta("card").get_theme_stylebox("panel")
	if face is FlowGradientBox:
		face.border = EDGE
	elif face is StyleBoxFlat:
		face.border_color = EDGE
	var kicker := HudKit.label("WHY IT FELL · %d%% → %d%%" % [notice["fromPct"], notice["toPct"]], HudKit.body_regular_font, 11, HudPanelDock.PARCHMENT_MUTED)
	HudKit.track(kicker, 0.88)
	card.add_child(kicker)
	card.add_child(panel.text(WHAT))
	card.add_child(panel.shaded_line(panel.text("Cause", HudPanelDock.LINE_TEXT, 13), panel.strong(String(notice["cause"]), HudPanelDock.NEGATIVE)))
	card.add_child(panel.shaded_line(panel.text("Fix", HudPanelDock.LINE_TEXT, 13), panel.strong(String(notice["fix"]), HudPanelDock.PARCHMENT_100)))
	var actions := HFlowContainer.new()
	actions.add_theme_constant_override("h_separation", 6)
	actions.add_theme_constant_override("v_separation", 6)
	var phone := panel.host.is_phone()
	var focus: Variant = notice.get("focus")
	if focus is Vector2i:
		var verb := "Take" if notice["kind"] == "hole" else "Show"
		actions.add_child(HudPanelDock.panel_button("%s (%d, %d)" % [verb, focus.x, focus.y], _show.bind(panel, focus, notice["kind"] == "hole"), phone))
	if notice["kind"] == "garrison":
		actions.add_child(HudPanelDock.panel_button("Garrison Many", _garrison_many.bind(panel), phone))
	if actions.get_child_count() > 0:
		card.add_child(actions)
	panel.add_card(column, card)


## "Take" (a hole) opens the tile's menu so Expand is one tap away; "Show" only centres and marks it.
static func _show(panel: HudPanelDock, at: Vector2i, take: bool) -> void:
	if take:
		panel.focus_tile(at.x, at.y)
	else:
		panel.look_at_tile(at.x, at.y)
	if panel.host.is_phone():
		panel.host.close()


## Pans to your frontier land tile nearest the camera, closes the panel and
## opens that tile's menu, whose Garrison Many… row starts the selection.
static func _garrison_many(panel: HudPanelDock) -> void:
	var session := panel.session
	var world := session.world
	var from := Vector2.ZERO
	if panel.game != null and panel.game.host != null and panel.game.host.get("rig") != null:
		from = Vector2(panel.game.host.rig.focus.x, panel.game.host.rig.focus.z)
	var best := -1
	var best_distance := INF
	for index: int in session.tiles:
		var tile: Dictionary = session.tiles[index]
		if String(tile.get("ownerId", "")) != session.self_id or String(tile.get("terrain", "")) != "LAND" or String(tile.get("ownershipState", "")) != "FRONTIER" or tile.get("fogged", false) == true:
			continue
		var dx := absf(index % world.width - from.x)
		var dy := absf(index / world.width - from.y)
		dx = minf(dx, world.width - dx)
		dy = minf(dy, world.height - dy)
		var distance := dx * dx + dy * dy
		if distance < best_distance or (distance == best_distance and index < best):
			best = index
			best_distance = distance
	if best < 0:
		var bar := panel.hud()
		if bar != null:
			bar.toast("No frontier tiles to garrison.", "", "info")
		return
	panel.host.close()
	panel.focus_tile(best % world.width, best / world.width)
