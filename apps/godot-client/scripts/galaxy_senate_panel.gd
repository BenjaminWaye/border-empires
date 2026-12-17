class_name GalaxySenatePanel
extends RefCounted
## The Galactic Senate panel, after the web's client-senate-panel-html.ts and
## client-senate-panel.ts: proposal list with quorum bars, the Embargo card,
## target picker and Raise Proposal. Proposals come from GET /hq/galaxy/senate.

const K = preload("res://scripts/galaxy_kit.gd")
const KEY := "senate"
const INFO := {
	"EMBARGO": ["⊘", 15, "Halves the target's Influence/Production trickle for 2 Cycles."],
	"CONTEST": ["⚔", 40, "Forces the named territory's Stability to 0 and opens a Defense Campaign."],
}
const HTTP_ERRORS := {
	401: "You must be signed in to use the Senate.",
	402: "Not enough Influence for this proposal.",
	403: "Only a Planet-holding empire may take this Senate action.",
	404: "That target is not a currently held territory.",
	409: "This action is on cooldown, already resolved, or already voted on.",
}
const PILL := {
	"EMBARGO": [Color("ffd68f"), Color(0.839, 0.588, 0.267, 0.18), Color(0.839, 0.588, 0.267, 0.4)],
	"CONTEST": [Color("f87171"), Color(0.973, 0.443, 0.443, 0.18), Color(0.973, 0.443, 0.443, 0.35)],
	"PENDING": [Color("ffd68f"), Color(1, 0.839, 0.58, 0.15), Color(1, 0.839, 0.58, 0.3)],
	"PASSED": [Color("7fd4c2"), Color(0.373, 0.722, 0.659, 0.18), Color(0.373, 0.722, 0.659, 0.35)],
	"FAILED": [Color("b9926a"), Color(0.725, 0.573, 0.416, 0.15), Color(0.725, 0.573, 0.416, 0.3)],
}


static func _relative(target_ms: float, now: float) -> String:
	var diff := target_ms - now
	if diff <= 0.0:
		return "any moment now"
	var hours := diff / 3600000.0
	if hours < 1.0:
		return "~%dm" % maxi(1, int(round(diff / 60000.0)))
	if hours < 48.0:
		return "~%dh" % int(round(hours))
	return "~%dd" % int(round(hours / 24.0))


static func build(view: GalaxySpaceView, body: VBoxContainer) -> void:
	view.api.need(KEY, "/hq/galaxy/senate", 20000.0, false)
	body.add_theme_constant_override("separation", 14)
	var head := PanelContainer.new()
	var head_style := K.box(Color.TRANSPARENT, Color("5fb8a8"), 0, 10, 0)
	head_style.set_border_width_all(0)
	head_style.border_width_left = 3
	head.add_theme_stylebox_override("panel", head_style)
	head.add_child(K.text("Galactic Senate", 15, K.TEXT, true, false))
	body.add_child(head)
	var listed: Variant = view.api.body(KEY).get("proposals")
	var proposals: Array = listed if listed is Array else []
	if proposals.is_empty():
		body.add_child(K.text("No Senate proposals yet.", 12, K.TAN))
	else:
		var list := VBoxContainer.new()
		list.add_theme_constant_override("separation", 8)
		for proposal: Variant in proposals:
			if proposal is Dictionary:
				list.add_child(_proposal(view, proposal))
		body.add_child(list)
	var form := VBoxContainer.new()
	form.add_theme_constant_override("separation", 10)
	var action := PanelContainer.new()
	action.add_theme_stylebox_override("panel", K.box(Color(0.09, 0.208, 0.188, 0.4), Color("5fb8a8"), 8, 10, 10))
	var facts := VBoxContainer.new()
	facts.add_theme_constant_override("separation", 2)
	facts.add_child(K.text(String(INFO["EMBARGO"][0]), 18, K.TEXT, false, false))
	facts.add_child(K.text("EMBARGO", 12, K.TEXT, true, false))
	facts.add_child(K.text("%d Influence" % int(INFO["EMBARGO"][1]), 11, K.GOLD, false, false))
	facts.add_child(K.text(String(INFO["EMBARGO"][2]), 10, K.TAN))
	action.add_child(facts)
	form.add_child(action)
	form.add_child(K.text("TARGET TERRITORY", 10, K.TAN, false, false))
	var options: Array = [["", "Choose a territory to target..."]]
	for target: Dictionary in view.targets:
		options.append([target["seasonId"], target["label"]])
	var picker := K.select(options, view.touch_height())
	picker.set_item_disabled(0, true)
	form.add_child(picker)
	var raise := K.button("Raise Proposal", Callable(), false, "", false, view.touch_height())
	raise.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	raise.pressed.connect(func() -> void:
		var target := K.selected_value(picker)
		view.senate_message = ""
		if target == "":
			return
		view.api.post("/hq/galaxy/senate/propose", {"type": "EMBARGO", "targetSeasonId": target}, func(code: int, _reply: Variant) -> void:
			view.senate_message = "Proposal raised." if code >= 200 and code < 300 else String(HTTP_ERRORS.get(code, "Could not raise this proposal."))
			view.api.forget([KEY])
			view.render()))
	form.add_child(raise)
	body.add_child(form)
	if view.senate_message != "":
		body.add_child(K.text(view.senate_message, 12, K.GOLD))


static func _proposal(view: GalaxySpaceView, proposal: Dictionary) -> Control:
	var kind := String(proposal.get("type", "EMBARGO"))
	var status := String(proposal.get("status", "PENDING"))
	var id := String(proposal.get("id", ""))
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", K.box(Color(0.085, 0.13, 0.11, 0.6), Color(0.373, 0.722, 0.659, 0.28), 8, 12, 10))
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 8)
	var main := K.row()
	var kind_colors: Array = PILL.get(kind, PILL["EMBARGO"])
	main.add_child(K.pill("%s %s" % [INFO.get(kind, INFO["EMBARGO"])[0], kind], kind_colors[0], kind_colors[1], kind_colors[2]))
	var target := String(proposal["targetSeasonId"] if proposal.get("targetSeasonId") != null else proposal.get("targetAuthUid", ""))
	main.add_child(K.text(target, 12, Color("d9c4a3"), true, false))
	var status_colors: Array = PILL.get(status, PILL["PENDING"])
	main.add_child(K.pill(status, status_colors[0], status_colors[1], status_colors[2]))
	if status == "PENDING" and proposal.get("resolvesAt") != null:
		main.add_child(K.text("resolves %s" % _relative(float(proposal["resolvesAt"]), view.now()), 11, K.TAN, false, false))
	column.add_child(main)
	var total := float(proposal.get("totalWeight", 0))
	if status == "PENDING" and total > 0.0 and proposal.get("quorumPct") != null:
		var cast := minf(100.0, float(proposal.get("castWeight", 0)) / total * 100.0)
		var quorum := float(proposal["quorumPct"]) * 100.0
		var voters := int(proposal.get("distinctVoters", 0))
		var cleared := cast >= quorum and voters >= int(proposal.get("minDistinctVoters", 0))
		var track := K.bar(cast / 100.0, Color("8fd9c8") if cleared else Color("5fb8a8"))
		var tick := ColorRect.new()
		tick.color = Color(0.984, 0.953, 0.902, 0.8)
		tick.mouse_filter = Control.MOUSE_FILTER_IGNORE
		track.add_child(tick)
		track.resized.connect(func() -> void:
			tick.size = Vector2(2, 14)
			tick.position = Vector2(track.size.x * minf(100.0, quorum) / 100.0, -3))
		column.add_child(track)
		var meta := HBoxContainer.new()
		var share := K.text("%d%% of %d%% quorum" % [int(round(cast)), int(round(quorum))], 10, K.TAN, false, false)
		share.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		meta.add_child(share)
		if proposal.get("minDistinctVoters") != null:
			meta.add_child(K.text("%d/%d voters" % [voters, int(proposal["minDistinctVoters"])], 10, K.TAN, false, false))
		column.add_child(meta)
	if status == "PENDING" and not view.senate_voted.has(id):
		var vote := K.button("Cast Vote", Callable(), false, "", false, view.touch_height())
		vote.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		vote.pressed.connect(func() -> void:
			view.senate_message = ""
			view.api.post("/hq/galaxy/senate/vote", {"proposalId": id}, func(code: int, _reply: Variant) -> void:
				if code >= 200 and code < 300:
					view.senate_voted[id] = true
					view.senate_message = "Vote cast."
				else:
					view.senate_message = String(HTTP_ERRORS.get(code, "Could not cast this vote."))
				view.api.forget([KEY])
				view.render()))
		column.add_child(vote)
	panel.add_child(column)
	return panel
