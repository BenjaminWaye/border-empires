class_name TileFacts
extends RefCounted
## The tile panel's fact strip (client-hud-v2-tile-facts.ts,
## client-hud-v2-muster-facts.ts): your flag's size and order, then a
## rival tile's fight (Odds, Risk). Each fact is {label, value, tone}
## where tone is "", "good" or "warn". Also the owner's stance tag
## (client-hud-v2-stance-tag.ts) drawn before their name.

const MAX_FACTS := 4
const FACT_BG := Color(0.133, 0.11, 0.075)          # #221c13
const FACT_GOOD := Color(0.725, 0.863, 0.627)       # .hud-v2-fact-good #b9dca0
const FACT_WARN := Color(0.941, 0.706, 0.541)       # .hud-v2-fact-warn #f0b48a


## tileFactsFor + leadWithMusterFacts, for the parts this client has:
## `preview` is the ATTACK_PREVIEW reply for this tile ({} when none);
## `risk` the launch tile a failed attack costs ({x, y, allied}) or {}.
static func facts_for(state: Dictionary, me: String, flags: OrdersState, index: int, preview: Dictionary, risk := {}, game: LiveGame = null) -> Array:
	var muster := _muster_facts(state, me, flags, index)
	var tile: Array = []
	if game != null:  # every kind of tile: buildings, towns, docks, land, wonders (TileFactsKinds)
		tile = TileFactsKinds.facts(game, index, state, _fight_facts(preview, risk))
	elif String(state.get("ownerId", "")) != me:
		tile.append_array(_fight_facts(preview, risk))
	var out := muster + tile
	var i := out.size() - 1
	while out.size() > MAX_FACTS and i >= muster.size():
		if String(out[i].get("tone", "")) != "warn":
			out.remove_at(i)
		i -= 1
	return out.slice(0, MAX_FACTS)


static func _muster_facts(state: Dictionary, me: String, flags: OrdersState, _index: int) -> Array:
	var muster: Variant = state.get("muster")
	if flags == null or not muster is Dictionary or String(muster.get("ownerId", me)) != me or String(state.get("ownerId", "")) != me:
		return []
	var cap := flags.flag_cap(int(muster.get("capLevel", 0)))
	var staged := int(floor(float(muster.get("amount", 0))))
	var mode := String(muster.get("mode", "HOLD"))
	return [
		{"label": "Muster", "value": "%d / %d manpower" % [staged, cap], "tone": "good" if staged >= cap else ""},
		{"label": "Order", "value": "Hold" if mode == "HOLD" else ("March" if mode == "MARCH" else "Advance")},
	]


## fightFacts: the preview's odds, and the launch tile a failed attack costs.
static func _fight_facts(preview: Dictionary, risk: Dictionary) -> Array:
	if preview.is_empty() or not bool(preview.get("valid", true)) or not preview.has("winChance"):
		return []
	var pct := int(round(float(preview["winChance"]) * 100.0))
	var besieged := false
	var defender: Variant = preview.get("defender")
	if defender is Dictionary:
		for entry: Variant in defender.get("battle", []):
			besieged = besieged or (entry is Dictionary and String(entry.get("label", "")) == "Besieged")
	var out: Array = [{"label": "Odds", "value": "%d%%%s" % [pct, " · Besieged" if besieged else ""], "tone": "good" if pct >= 50 else "warn"}]
	if not risk.is_empty():
		out.append({"label": "Risk", "value": "%s (%d, %d) if beaten back" % ["Ally loses" if bool(risk.get("allied", false)) else "Lose", int(risk.get("x", 0)), int(risk.get("y", 0))], "tone": "warn"})
	return out


## .hud-v2-tile-facts: wrapped chips, the label in small gold capitals.
static func strip(facts: Array) -> Control:
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 6)
	flow.add_theme_constant_override("v_separation", 6)
	for fact: Dictionary in facts:
		var tone := String(fact.get("tone", ""))
		var chip := PanelContainer.new()
		var box := HudKit.box(FACT_BG, Color(FACT_WARN, 0.45) if tone == "warn" else HudKit.GILT, 0)
		box.content_margin_left = 9
		box.content_margin_right = 9
		box.content_margin_top = 3
		box.content_margin_bottom = 3
		chip.add_theme_stylebox_override("panel", box)
		var line := HudKit.row(6)
		var label := HudKit.label(String(fact["label"]).to_upper(), HudKit.title_font, 10, HudKit.GOLD)
		HudKit.track(label, 1.0)
		label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		line.add_child(label)
		var tint := FACT_GOOD if tone == "good" else (FACT_WARN if tone == "warn" else HudKit.TEXT)
		line.add_child(HudKit.label(String(fact["value"]), HudKit.body_font, 13, tint))
		chip.add_child(line)
		flow.add_child(chip)
	return flow


## ownerStanceTagHtml's stance for a tile owner: "" for yours and unowned.
static func stance(owner: String, me: String, social: Dictionary) -> String:
	if owner == "" or owner == me:
		return ""
	if owner.begins_with("barbarian"):
		return "hostile"
	if owner in Array(social.get("allies", [])):
		return "ally"
	for truce: Variant in social.get("activeTruces", []):
		if truce is Dictionary and String(truce.get("otherPlayerId", "")) == owner:
			return "truce"
	return "hostile"


## The tag's words: "Fealty", "Truce 5h", "Hostile" (DIPLOMACY_OVERLAY_LABELS).
static func stance_label(kind: String, owner: String, social: Dictionary, now_ms: float) -> String:
	if kind == "truce":
		for truce: Variant in social.get("activeTruces", []):
			if truce is Dictionary and String(truce.get("otherPlayerId", "")) == owner:
				return "Truce " + SocialTerms.remaining(float(truce.get("endsAt", 0)), now_ms)
	return {"ally": "Fealty", "truce": "Truce", "hostile": "Hostile"}.get(kind, "")


## .hud-v2-stance-tag: 11px words in a 1px box of the stance's colour.
static func tag(kind: String, words: String) -> Control:
	var tint: Color = {"ally": HudKit.GREEN_HI, "truce": HudKit.AMBER}.get(kind, HudKit.RED_HI)
	var edge: Color = {"ally": HudKit.GREEN, "truce": HudKit.AMBER}.get(kind, HudKit.RED)
	var chip := PanelContainer.new()
	var box := HudKit.box(Color(0, 0, 0, 0), edge, 0)
	box.content_margin_left = 5
	box.content_margin_right = 5
	box.content_margin_top = 0
	box.content_margin_bottom = 0
	chip.add_theme_stylebox_override("panel", box)
	chip.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	chip.add_child(HudKit.label(words, HudKit.body_font, 11, tint))
	chip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return chip
