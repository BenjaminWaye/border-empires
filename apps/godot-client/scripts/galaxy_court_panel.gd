class_name GalaxyCourtPanel
extends RefCounted
## The Duke panel's Court and Log tabs, after the web's
## client-duke-court-html.ts, client-duke-politics-html.ts,
## client-duke-court-wager-html.ts and client-duke-hall-html.ts. Every value
## comes from the Duke status the gateway sent.

const K = preload("res://scripts/galaxy_kit.gd")
const F = preload("res://scripts/galaxy_format.gd")
const DIGEST_COLORS := {"COMBAT": "f0e0c8", "COURT": "9fdcd2", "INTEL": "c9d6ff", "ECONOMY": "e8d6a8", "POLITICS": "f2c4a8"}
const SMALL := "[color=#b9926a][font_size=11]%s[/font_size][/color]"


static func build_court(view: GalaxySpaceView, body: VBoxContainer) -> String:
	var status := view.status
	var court: Dictionary = status["court"]
	var meters: Dictionary = status["meters"]
	var now := view.now()
	var h := view.touch_height()
	if String(court.get("offer", {}).get("status", "")) == "PENDING":
		var offer := K.card(body, "An offer from the Court", "", true)
		offer.add_child(K.text("Accept 30 days of Court protection: Warden incursions will not touch you. In return you cannot Move Against the Court for 90 days. This offer is made once. Declining costs nothing."))
		var answers := K.row()
		answers.add_child(K.button("Accept protection", view.act.bind("/hq/galaxy/duke/court-offer", {"accept": true}), false, "", false, h))
		answers.add_child(K.button("Decline", view.act.bind("/hq/galaxy/duke/court-offer", {"accept": false}), true, "", false, h))
		offer.add_child(answers)
	if status.get("politics") is Dictionary:
		_politics(view, body, status["politics"])
	var strength := K.card(body, "Court Strength", "%s of %s" % [F.n(court["current"]), F.n(court["start"])])
	var era := "Era [b]%s[/b]" % F.n(court["era"])
	if bool(court.get("isEmperor", false)):
		var hall: Array = court.get("hallOfFame", [])
		era += " · [b]You hold the throne[/b] from era %s" % F.n(hall[0]["era"] if not hall.is_empty() else float(court["era"]) - 1.0)
	strength.add_child(K.line(era))
	strength.add_child(K.bar(float(court["current"]) / float(court["start"]) if float(court["start"]) > 0.0 else 0.0, K.RED))
	strength.add_child(K.note(F.COURT_STRENGTH_HELP))
	strength.add_child(K.line("Your Domain Weight [b]%s[/b] · #%d of %s. You have wagered %s Influence so far." % [F.n(meters["domainWeight"]), int(meters["rank"]), F.plural(int(meters["dukeCount"]), "Duke"), F.n(court.get("myContribution", 0))]))
	strength.add_child(K.note(F.DOMAIN_WEIGHT_HELP))
	_wager(view, body)
	var hall_card := K.card(body, "Hall of Fame")
	var entries: Array = court.get("hallOfFame", [])
	if entries.is_empty():
		hall_card.add_child(K.note("No era has ended yet. When the Court falls, the Duke with the highest Domain Weight takes the throne and is remembered here, and a new era begins with the Court at full strength."))
	for entry: Dictionary in entries:
		hall_card.add_child(K.rich(("• [b]Era %s[/b] %s " + SMALL) % [F.n(entry["era"]), K.esc(entry["emperorLabel"]), "Domain Weight %s, %s" % [F.n(entry["domainWeight"]), F.age(float(entry["endedAt"]), now)]]))
	var wardens := K.card(body, "Wardens")
	var economy: Dictionary = status.get("economy", {})
	var per := float(economy.get("incursionsPerCyclePerSystem", 0))
	wardens.add_child(K.note(F.WARDEN_HELP))
	wardens.add_child(K.line("Right now each Planet takes about [b]%s[/b] incursion%s per Cycle, out of %s shared across the galaxy." % [F.n(per), "" if is_equal_approx(per, 1.0) else "s", F.n(economy.get("wardenPoolPerCycle", 0))]))
	return "The Court"


static func _politics(view: GalaxySpaceView, body: VBoxContainer, politics: Dictionary) -> void:
	var now := view.now()
	var h := view.touch_height()
	var writ: Variant = politics.get("writ")
	if writ is Dictionary:
		var card := K.card(body, "A Writ of Advancement", "%s left" % F.duration(float(writ["expiresAt"]) - now), true)
		var what := "a Fighter of your own, free"
		if String(writ["kind"]) != "FIGHTER":
			what = "a Court Fighter to raid %s. It will look like any other raid" % String(writ["targetLabel"] if writ.get("targetLabel") != null else "a rival")
		card.add_child(K.text("A Court envoy offers you %s. Nobody else will know whether you take it. Taking it gives the Court back 3 Strength." % what))
		var answers := K.row()
		answers.add_child(K.button("Take the Writ", view.act.bind("/hq/galaxy/duke/writ", {"accept": true}), false, "", false, h))
		answers.add_child(K.button("Send the envoy away", view.act.bind("/hq/galaxy/duke/writ", {"accept": false}), true, "", false, h))
		card.add_child(answers)
	if bool(politics.get("favor", {}).get("revoked", false)):
		var card := K.card(body, "The Court has turned a blind eye to you", "", true)
		card.add_child(K.note(F.BLIND_EYE_HELP))
		var lender := {}
		for system: Dictionary in view.status.get("systems", []):
			if lender.is_empty() and system.get("fighters", []).any(func(hull: Variant) -> bool: return float(hull) > 0.0):
				lender = system
		if lender.is_empty():
			card.add_child(K.note("You have no Fighter at home to lend. Build one first."))
		else:
			var row := K.row()
			row.add_child(K.button("Lend a Fighter from %s" % lender["label"], view.act.bind("/hq/galaxy/duke/systems/%s/lend" % String(lender["seasonId"]).uri_encode(), {}), false, "", false, h))
			card.add_child(row)
	var grievances := K.card(body, "Grievances", "Renown %s" % F.n(politics.get("renown", 0)))
	for against: Dictionary in politics.get("grievancesAgainstMe", []):
		grievances.add_child(K.rich("• [b]%s[/b] has a grievance against you for another %s." % [K.esc(against["fromLabel"]), F.duration(float(against["expiresAt"]) - now)]))
	var mine: Variant = politics.get("grievance")
	if mine is Dictionary:
		var hits := int(mine["hits"])
		grievances.add_child(K.line("Your grievance against [b]%s[/b]: %d hit%s so far, %s left." % [K.esc(mine["targetLabel"]), hits, "" if hits == 1 else "s", F.duration(float(mine["expiresAt"]) - now)]))
	var rivals: Array = politics.get("rivals", [])
	if not (mine is Dictionary) and not rivals.is_empty():
		var options: Array = []
		for rival: Dictionary in rivals:
			var cost := "free, the Court looks away" if float(rival["grievanceCost"]) == 0.0 else "%s Influence" % F.n(rival["grievanceCost"])
			options.append([rival["seasonId"], "%s%s, Domain Weight %s, %s" % [rival["label"], " (AI)" if bool(rival.get("isAi", false)) else "", F.n(rival["weight"]), cost]])
		var row := K.row()
		var picker := K.select(options, h)
		picker.custom_minimum_size.x = 200
		row.add_child(picker)
		row.add_child(K.button("Declare a grievance", func() -> void: view.act("/hq/galaxy/duke/grievance", {"targetSeasonId": K.selected_value(picker)}), false, "", false, h))
		grievances.add_child(row)
		grievances.add_child(K.note("You have %s Influence." % F.n(view.status["influence"])))
	grievances.add_child(K.note(F.GRIEVANCE_HELP))


static func _petition_reason(status: Dictionary, now: float) -> String:
	var court: Dictionary = status["court"]
	var decree: Dictionary = status.get("decree", {})
	if bool(court.get("fallen", false)):
		return "The Court has fallen."
	if not bool(court.get("canMoveAgainstCourt", false)):
		return "Locked by the Court's offer."
	if not bool(decree.get("ready", false)) and decree.get("readyAt") != null:
		return "You've used today's decree. Next in %s." % F.duration(float(decree["readyAt"]) - now)
	if float(status["influence"]) < float(court["minWager"]):
		return "You need at least %s Influence." % F.n(court["minWager"])
	return ""


static func _wager(view: GalaxySpaceView, body: VBoxContainer) -> void:
	var status := view.status
	var court: Dictionary = status["court"]
	var influence := float(status["influence"])
	var card := K.card(body, "Move Against the Court", "your decree for the day")
	var upkeep := float(status.get("economy", {}).get("developmentUpkeepPerCycle", 0))
	card.add_child(K.note("Wager Influence. Every 5 Influence lowers Court Strength by 1 and raises your Domain Weight by 1. It is spent either way."))
	card.add_child(K.line("You have [b]%s Influence[/b]. It also pays for development upkeep%s, and if it runs out Stability starts to drain." % [F.n(influence), (" (%s per Cycle now)" % F.n(upkeep)) if upkeep > 0.0 else ""]))
	var reason := _petition_reason(status, view.now())
	var h := view.touch_height()
	if reason != "":
		card.add_child(K.note(reason))
		return
	if view.wager == null:
		var open_row := K.row()
		open_row.add_child(K.button("Choose a wager", view.set_wager.bind(float(court["minWager"])), false, "", false, h))
		card.add_child(open_row)
		return
	var low := float(court["minWager"])
	var high := maxf(low, influence)
	var value := clampf(floorf(float(view.wager)), low, high)
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", K.box(Color(0, 0, 0, 0.25), Color(K.BRASS, 0.25), 6, 10, 10))
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 4)
	var head := HBoxContainer.new()
	var caption := K.text("Wager", 12, K.NOTE, false, false)
	caption.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(caption)
	var amount := K.text("%s Influence" % F.n(value), 16, K.GOLD, true, false)
	head.add_child(amount)
	column.add_child(head)
	var slider := HSlider.new()
	slider.min_value = low
	slider.max_value = high
	slider.step = 1.0
	slider.value = value
	slider.editable = high > low
	slider.custom_minimum_size = Vector2(0, 40)
	slider.focus_mode = Control.FOCUS_NONE
	slider.add_theme_stylebox_override("slider", K.box(Color(0, 0, 0, 0.5), Color(K.BRASS, 0.5), 3, 0, 3))
	slider.add_theme_stylebox_override("grabber_area", K.box(Color("d9ad52"), Color.TRANSPARENT, 3, 0, 3))
	slider.add_theme_stylebox_override("grabber_area_highlight", K.box(Color("d9ad52"), Color.TRANSPARENT, 3, 0, 3))
	column.add_child(slider)
	var ends := HBoxContainer.new()
	var low_end := K.text(F.n(low), 11, Color("9a8060"), false, false)
	low_end.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ends.add_child(low_end)
	ends.add_child(K.text(F.n(high), 11, Color("9a8060"), false, false))
	column.add_child(ends)
	var preview: Array = F.wager_preview(value, influence, low, float(court["current"]))
	var preview_label := K.text(String(preview[0]), 12, K.GOLD)
	column.add_child(preview_label)
	var row := K.row()
	var move := K.button("Wager %s Influence" % F.n(value), Callable(), false, "", not bool(preview[1]) or view.wager_sending, h)
	move.pressed.connect(func() -> void: view.move_against_court(slider.value))
	row.add_child(move)
	row.add_child(K.button("Cancel", view.set_wager.bind(null), true, "", false, h))
	column.add_child(row)
	slider.value_changed.connect(func(next: float) -> void:
		view.wager = next
		var fresh: Array = F.wager_preview(next, influence, low, float(court["current"]))
		amount.text = "%s Influence" % F.n(next)
		preview_label.text = String(fresh[0])
		move.text = "Wager %s Influence" % F.n(next)
		move.disabled = not bool(fresh[1]) or view.wager_sending)
	panel.add_child(column)
	card.add_child(panel)


static func build_log(view: GalaxySpaceView, body: VBoxContainer) -> String:
	var status := view.status
	var now := view.now()
	var intel: Array = status.get("intel", [])
	if not intel.is_empty():
		var surveyed := K.card(body, "Surveyed systems")
		for entry: Dictionary in intel:
			var defence := "undefended" if entry.get("defenderHull") == null else "defended (Fighter hull %s%%)" % F.n(entry["defenderHull"])
			var seen := "live, a Probe is watching" if bool(entry.get("live", false)) else F.age(float(entry["at"]), now)
			surveyed.add_child(K.rich(("• [b]%s[/b] Stability %s, %s " + SMALL) % [K.esc(entry["label"]), F.n(entry["stability"]), defence, seen]))
	var away := K.card(body, "While you were away")
	var digest: Array = status.get("digest", [])
	if digest.is_empty():
		away.add_child(K.note("Nothing yet."))
	for entry: Dictionary in digest:
		away.add_child(K.rich(("• " + SMALL + " %s") % [F.age(float(entry["at"]), now), K.esc(entry["text"])], 13, Color(String(DIGEST_COLORS.get(String(entry["kind"]), "f0e0c8")))))
	return "Log"
