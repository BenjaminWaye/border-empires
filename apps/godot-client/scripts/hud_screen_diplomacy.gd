class_name HudScreenDiplomacy
extends HudScreenBase
## Requests waiting on us or on others, then every other empire with its
## standing towards us and the offers we can make.


func listens() -> Array:
	return ["social"]


func interval() -> float:
	return 30.0 if not as_array(session.social.get("activeTruces")).is_empty() else 0.0


func note() -> String:
	return "%d allies · %d truces" % [_allies().size(), _truces().size()]


func _allies() -> Array:
	var ids: Array = []
	for entry: Variant in as_array(session.social.get("allies")):
		var id := String(pick(entry, ["id", "playerId"], "")) if entry is Dictionary else String(entry)
		if id != "":
			ids.append(id)
	return ids


## Other player's id -> when the truce ends (server ms, 0 if unknown).
func _truces() -> Dictionary:
	var out := {}
	for entry: Variant in as_array(session.social.get("activeTruces")):
		if not (entry is Dictionary):
			continue
		var other := String(pick(entry, ["otherPlayerId", "playerId", "withPlayerId"], ""))
		if other == "":
			var a := String(pick(entry, ["playerAId", "fromPlayerId"], ""))
			var b := String(pick(entry, ["playerBId", "toPlayerId"], ""))
			other = b if a == session.self_id else a
		if other != "" and other != session.self_id:
			out[other] = float(pick(entry, ["endsAt", "expiresAt"], 0.0))
	return out


func _request_id(request: Dictionary) -> String:
	return String(pick(request, ["id", "requestId"], ""))


func _who(request: Dictionary, outgoing: bool) -> Array:
	var id := String(pick(request, ["toPlayerId", "toId", "targetPlayerId"] if outgoing else ["fromPlayerId", "fromId"], ""))
	var named := String(pick(request, ["toName", "toPlayerName", "targetPlayerName"] if outgoing else ["fromPlayerName", "fromName"], ""))
	return [id, named if named != "" else player_name(id)]


func build(body: VBoxContainer) -> void:
	var incoming := 0
	var groups := [
		["allianceRequests", "Alliance offered", "ALLIANCE", false], ["truceRequests", "Truce offered", "TRUCE", false],
		["outgoingAllianceRequests", "Alliance sent", "ALLIANCE", true], ["outgoingTruceRequests", "Truce sent", "TRUCE", true],
	]
	var rows: Array = []
	for group: Array in groups:
		for request: Variant in as_array(session.social.get(group[0])):
			if request is Dictionary:
				rows.append(_request_row(request, group[1], group[2], group[3]))
				incoming += 0 if group[3] else 1
	section(body, "Requests", "%d waiting" % incoming if incoming > 0 else "")
	if rows.is_empty():
		empty(body, "No requests")
	for row: Control in rows:
		body.add_child(row)
	var allies := _allies()
	var truces := _truces()
	var others: Array = []
	for entry: Variant in as_array(session.init.get("playerStyles")):
		if entry is Dictionary:
			var id := String(entry.get("id", ""))
			if id != "" and id != session.self_id and not id.begins_with("barbarian"):
				others.append(entry)
	others.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var rank_a := _standing(String(a["id"]), allies, truces)
		var rank_b := _standing(String(b["id"]), allies, truces)
		return rank_a < rank_b if rank_a != rank_b else String(a.get("name", "")).naturalnocasecmp_to(String(b.get("name", ""))) < 0)
	section(body, "Empires", str(others.size()))
	if others.is_empty():
		empty(body, "No other empires")
	for entry: Dictionary in others:
		body.add_child(_empire_row(entry, allies, truces))


func _standing(id: String, allies: Array, truces: Dictionary) -> int:
	return 0 if id in allies else (1 if truces.has(id) else 2)


func _request_row(request: Dictionary, label: String, family: String, outgoing: bool) -> Control:
	var who := _who(request, outgoing)
	var id := _request_id(request)
	var panel := card()
	var line := HudKit.row(8)
	line.add_child(HudKit.swatch(color_of(String(who[0])), 12))
	var column := HudKit.column(0)
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	column.add_child(name_label(String(who[1])))
	var detail := label
	if request.has("durationHours"):
		detail += " · %dh" % int(request["durationHours"])
	column.add_child(figure(detail, HudKit.MUTED, 10))
	line.add_child(column)
	if outgoing:
		line.add_child(small_button("Cancel", false, func() -> void: session.send(family + "_CANCEL", {"requestId": id})))
	else:
		line.add_child(small_button("Accept", true, func() -> void: session.send(family + "_ACCEPT", {"requestId": id})))
		line.add_child(small_button("Reject", false, func() -> void: session.send(family + "_REJECT", {"requestId": id})))
	panel.add_child(line)
	return panel


func _empire_row(entry: Dictionary, allies: Array, truces: Dictionary) -> Control:
	var id := String(entry["id"])
	var named := String(entry.get("name", id))
	var target := {"targetPlayerName": named, "targetPlayerId": id}
	var panel := card()
	var line := HudKit.row(8)
	line.add_child(HudKit.swatch(color_of(id), 12))
	line.add_child(name_label(named))
	var status := "—"
	var tint := HudKit.MUTED
	if id in allies:
		status = "Ally"
		tint = GOOD
	elif truces.has(id):
		var left := float(truces[id]) - session.now_ms()
		status = "Truce %s" % span(left) if float(truces[id]) > 0.0 else "Truce"
		tint = HudKit.GOLD
	line.add_child(figure(status, tint, 11))
	var buttons: Array[Button] = []
	if id in allies:
		buttons.append(small_button("Break alliance", false, func() -> void: session.send("ALLIANCE_BREAK", {"targetPlayerId": id})))
	else:
		var sent := _sent_to(id, "outgoingAllianceRequests")
		var offer := small_button("Alliance sent" if sent else "Offer alliance", false, func() -> void: session.send("ALLIANCE_REQUEST", target))
		offer.disabled = sent
		buttons.append(offer)
	if truces.has(id):
		buttons.append(small_button("Break truce", false, func() -> void: session.send("TRUCE_BREAK", {"targetPlayerId": id})))
	elif not (id in allies):
		if _sent_to(id, "outgoingTruceRequests"):
			var waiting := small_button("Truce sent", false, func() -> void: pass)
			waiting.disabled = true
			buttons.append(waiting)
		else:
			for hours: int in [12, 24]:
				var fields := target.duplicate()
				fields["durationHours"] = hours
				buttons.append(small_button("Truce %dh" % hours, false, func() -> void: session.send("TRUCE_REQUEST", fields)))
	if host.is_phone():
		var column := HudKit.column(6)
		column.add_child(line)
		var flow := HFlowContainer.new()
		flow.add_theme_constant_override("h_separation", 6)
		flow.add_theme_constant_override("v_separation", 6)
		for button: Button in buttons:
			flow.add_child(button)
		column.add_child(flow)
		panel.add_child(column)
	else:
		for button: Button in buttons:
			line.add_child(button)
		panel.add_child(line)
	return panel


func _sent_to(id: String, key: String) -> bool:
	for request: Variant in as_array(session.social.get(key)):
		if request is Dictionary and String(_who(request, true)[0]) == id:
			return true
	return false
