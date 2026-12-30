class_name HudScreenTownText
extends RefCounted
## The Town screen's figures and words, ported from the web: growth
## (client-town-growth.ts, client-hud-v2-tile-facts.ts townGrowth,
## client-town-focus.ts townGrowthEtaPrecise), coin note
## (client-town-plot-income.ts), terrain (client-town-terrain-modifiers.ts,
## client-town-tile-terrain.ts), the town's manpower (shared
## terrainAdjustedTownManpower, from data/build_catalog.json) and the focus
## card's options (client-town-focus.ts townFocusCard).

const D := preload("res://scripts/hud_screen_towns_data.gd")
const MILESTONES := {"SETTLEMENT": ["Town", 10000.0], "TOWN": ["City", 100000.0], "CITY": ["Great City", 1000000.0], "GREAT_CITY": ["Monumental City", 5000000.0]}
const TAGLINES := {
	"BALANCED": "Everyone keeps to their work",
	"GROWTH": "Shelter families so they multiply",
	"LEVY": "Draft more into Ancillary service",
	"COMMERCE": "Hire labour offworld for credit",
}


static func tier_label(tier: String) -> String:
	return {"METROPOLIS": "Monumental City", "GREAT_CITY": "Great City", "SETTLEMENT": "Settlement", "TOWN": "Town"}.get(tier, "City")


static func milestone(town: Dictionary) -> Array:
	return MILESTONES.get(String(town.get("populationTier", "")), [])


static func fmt(value: float) -> String:
	return HudScreenBase.num(value)


static func _num(town: Dictionary, key: String) -> float:
	return float(town[key]) if D.number(town.get(key)) else 0.0


## formatRoughMinutes: "45m", "3h", "4d", "2w".
static func rough(minutes: float) -> String:
	if not is_finite(minutes) or minutes <= 0.0:
		return "now"
	if minutes < 60.0:
		return "%dm" % int(ceil(minutes))
	var hours := minutes / 60.0
	if hours < 24.0:
		return "%dh" % int(ceil(hours))
	var days := hours / 24.0
	return "%dd" % int(ceil(days)) if days < 14.0 else "%dw" % int(ceil(days / 7.0))


## townFocusDuration: "41h", "4.5d".
static func duration(minutes: float) -> String:
	if not is_finite(minutes) or minutes <= 0.0:
		return "now"
	var hours := minutes / 60.0
	if hours < 1.0:
		return "%dm" % maxi(1, int(round(minutes)))
	if hours < 72.0:
		return "%dh" % int(round(hours))
	return "%.1fd" % (hours / 24.0)


## The focus card's countdown: "37m", "1h 37m".
static func until(ms: float) -> String:
	var minutes := maxi(0, int(ceil(ms / 60000.0)))
	if minutes >= 24 * 60:
		return duration(minutes)
	return "%dh %02dm" % [minutes / 60, minutes % 60] if minutes >= 60 else "%dm" % minutes


static func _blocker(town: Dictionary, now: float) -> String:
	if _num(town, "captureShockUntil") > now:
		return "Recently captured"
	if _num(town, "nearbyWarPausedUntil") > now:
		return "Nearby war"
	for modifier: Variant in town.get("growthModifiers", []):
		if modifier is Dictionary and float(modifier.get("deltaPerMinute", 0)) < 0.0:
			var label := String(modifier.get("label", ""))
			return "" if label == "Long time peace" else label
	return ""


static func paused(town: Dictionary, now: float) -> bool:
	return _blocker(town, now) != "" or town.get("isFed") == false or _num(town, "populationGrowthPerMinute") <= 0.0


static func _pause_reason(town: Dictionary, now: float) -> String:
	var blocker := _blocker(town, now)
	if blocker == "Recently captured":
		return "recently captured"
	if blocker == "Nearby war":
		return "nearby war, resumes in ~%s" % rough((_num(town, "nearbyWarPausedUntil") - now) / 60000.0) if _num(town, "nearbyWarPausedUntil") > now else "nearby war"
	if town.get("isFed") == false:
		return "town is unfed"
	if _num(town, "population") >= _num(town, "maxPopulation") and town.has("maxPopulation"):
		return "population cap reached"
	return ""


## townNextGrowthEtaLabel (the paused wording) / townGrowthEtaPrecise.
static func eta(town: Dictionary, now: float) -> String:
	var next := milestone(town)
	if next.is_empty():
		return "Max tier reached"
	var rate := _num(town, "populationGrowthPerMinute")
	if paused(town, now):
		var why := _pause_reason(town, now)
		return "%s growth paused (%s)" % [next[0], why] if why != "" else "%s growth paused" % next[0]
	var remaining := maxf(0.0, float(next[1]) - _num(town, "population"))
	return "%s ready" % next[0] if remaining <= 0.0 else "%s in ~%s" % [next[0], duration(remaining / rate)]


## populationPerMinuteLabel, or Paused.
static func rate(town: Dictionary, now: float) -> String:
	if paused(town, now):
		return "Paused"
	var per := _num(town, "populationGrowthPerMinute")
	var sign := "+" if per > 0.0 else ("-" if per < 0.0 else "")
	var mag := absf(per)
	if mag >= 100.0:
		return "%s%s/m" % [sign, fmt(mag)]
	return "%s%.1f/m" % [sign, mag] if mag >= 10.0 else "%s%.2f/m" % [sign, mag]


## townCoinNote.
static func coin_note(town: Dictionary) -> String:
	if not (town.get("isFed") is bool):
		return ""
	if not town["isFed"]:
		return "Unfed"
	var plots := plot_note(town)
	if plots == "":
		plots = D.no_coin_note(town)
	return "Fed · %s" % plots if plots != "" else "Fed"


static func plot_note(town: Dictionary) -> String:
	if town.get("isFed") == false or String(town.get("populationTier", "")) == "SETTLEMENT":
		return ""
	if not D.number(town.get("supportCurrent")) or not D.number(town.get("supportMax")) or _num(town, "supportMax") <= 0.0:
		return ""
	if _num(town, "supportCurrent") >= _num(town, "supportMax"):
		return ""
	return "%d/%d plots garrisoned" % [int(town["supportCurrent"]), int(town["supportMax"])]


## townTerrainForTile: [profile, coastal].
static func terrain(session: LiveSession, index: int, town: Dictionary) -> Array:
	var stored := String(town.get("terrainProfile", ""))
	var biome := int(session.world.biome[index]) if index < session.world.biome.size() else 0
	var profile := stored if stored != "" else ("TUNDRA" if biome == 3 else ("DESERT" if biome == 1 or biome == 2 else "GRASS"))
	var coastal := bool(town.get("coastal", false)) or stored == "COASTAL_DESERT" or (stored == "" and biome == 2)
	return [profile, coastal]


static func _profile(profile: String) -> Dictionary:
	var profiles: Dictionary = BuildCatalogState.data().get("town", {}).get("profiles", {})
	return profiles.get("DESERT" if profile == "COASTAL_DESERT" else profile, profiles.get("GRASS", {}))


static func _coastal(profile: String, coastal: bool) -> bool:
	return coastal or profile == "COASTAL_DESERT"


## townCharacterLabelForProfile: "Standard Town", "Trade Town · Coastal Town".
static func character(profile: String, coastal: bool) -> String:
	var label := String(_profile(profile).get("label", "Standard Town"))
	return "%s · Coastal Town" % label if _coastal(profile, coastal) else label


static func _pct(mult: Variant) -> int:
	return int(round((float(mult) - 1.0) * 100.0))


## The "Town bonuses" rows: [[label, mods text]].
static func terrain_rows(profile: String, coastal: bool) -> Array:
	var terrain := _profile(profile)
	var rows: Array = [[("Trade Town" if profile in ["DESERT", "COASTAL_DESERT"] else String(terrain.get("label", ""))), _mods(terrain)]]
	if _coastal(profile, coastal):
		rows.append(["Coastal Town", _mods(BuildCatalogState.data().get("town", {}).get("coastal", {}))])
	return rows


static func _mods(m: Dictionary) -> String:
	var gold := _pct(m.get("goldMultiplier", 1))
	var cap := _pct(m.get("manpowerCapacityMultiplier", 1))
	var regen := _pct(m.get("manpowerRegenerationMultiplier", 1))
	if gold == 0 and cap == 0 and regen == 0:
		return "No terrain bonus"
	var signed := func(n: int) -> String: return "%s%d%%" % ["+" if n >= 0 else "", n]
	return "Coin %s · Manpower cap %s · Regen %s" % [signed.call(gold), signed.call(cap), signed.call(regen)]


## terrainAdjustedTownManpower: {cap, regenPerMinute}.
static func manpower(tier: String, profile: String, coastal: bool) -> Dictionary:
	var table: Dictionary = BuildCatalogState.data().get("town", {}).get("manpower", {})
	var entry: Variant = table.get("%s|%s|%s" % [tier, profile, "true" if coastal else "false"])
	return entry if entry is Dictionary else {"cap": 0.0, "regenPerMinute": 0.0}


static func per_batch(regen_per_minute: float) -> float:
	return regen_per_minute * float(BuildCatalogState.data().get("town", {}).get("perBatch", 240))


## townFocusCard: the four options with their Coin/day, MP/refill and time to the next tier.
static func focus_card(session: LiveSession, index: int, base_regen: float) -> Dictionary:
	var tile: Dictionary = session.tiles.get(index, {})
	var town: Dictionary = tile.get("town", {})
	var now := session.now_ms()
	var active := D.shown_focus(town)
	var applied: Array = D.MULT.get(String(town.get("focus", "BALANCED")), D.MULT["BALANCED"])
	var coin_known := D.number(town.get("goldPerMinute"))
	var coin_base := D.coin_per_minute(tile, now) * 1440.0 / float(applied[2])
	var mp_base := per_batch(base_regen)
	var is_paused := paused(town, now)
	var next := milestone(town)
	var growth_now := 0.0 if is_paused else _num(town, "populationGrowthPerMinute")
	var remaining := maxf(0.0, float(next[1]) - _num(town, "population")) if not next.is_empty() else 0.0
	var options: Array = []
	for focus: String in D.FOCUSES:
		var mult: Array = D.MULT[focus]
		var growth := {"value": "Paused" if is_paused else ("—" if not next.is_empty() else "Max"), "delta": "", "tone": "same", "change": 0}
		if not next.is_empty() and growth_now > 0.0:
			var base_rate := growth_now / float(applied[0])
			var minutes := remaining / (base_rate * float(mult[0]))
			var hours := (minutes - remaining / base_rate) / 60.0
			var delta := "" if absf(hours) < 1.0 else "%s%s" % ["−" if hours < 0.0 else "+", duration(absf(hours) * 60.0)]
			growth = {"value": "~" + duration(minutes), "delta": delta, "tone": "same" if delta == "" else ("up" if hours < 0.0 else "down"), "change": int(round(hours))}
		var parts := _rule_parts(focus)
		options.append({
			"focus": focus, "name": D.FOCUS_NAMES[focus], "tagline": TAGLINES[focus], "rule": D.focus_rule(focus),
			"state": "active" if focus == active else "idle",
			"coin": _stat(coin_base * float(mult[2]), coin_base) if coin_known else {"value": "…", "delta": "", "tone": "same", "change": 0},
			"manpower": _stat(mp_base * float(mult[1]), mp_base),
			"growth": growth,
			"trade": parts[0] if parts[0] != "" else "No change",
			"cost": " · ".join(parts[1]) if parts[0] != "" else "",
			"cost_short": parts[2] if parts[0] != "" else "",
		})
	return {
		"options": options, "active": active,
		"next_refill_ms": maxf(0.0, D.next_refill_at(session.self_id, now) - now),
		"locked_ms": D.locked_in_ms(town, now),
		"growth_label": "To %s" % next[0] if not next.is_empty() else "Growth",
		"paused": is_paused, "unfed": town.get("isFed") == false,
	}


static func _stat(option: float, balanced: float) -> Dictionary:
	var diff := int(round(option)) - int(round(balanced))
	return {"value": fmt(option), "change": diff, "delta": "" if diff == 0 else "%s%s" % ["+" if diff > 0 else "−", fmt(absf(diff))], "tone": "up" if diff > 0 else ("down" if diff < 0 else "same")}


## [gain, costs, short costs] ("MP +20%", ["Coin −10%", "Growth −10%"], "Others −10%").
static func _rule_parts(focus: String) -> Array:
	var mult: Array = D.MULT[focus]
	var gains := PackedStringArray()
	var costs := PackedStringArray()
	var cut_values: Array = []
	for output: Array in [[1, "MP"], [2, "Coin"], [0, "Growth"]]:
		var value: float = mult[output[0]]
		var text := "%s %s%d%%" % [output[1], "+" if value >= 1.0 else "−", int(round(absf(value - 1.0) * 100.0))]
		if value > 1.0:
			gains.append(text)
		elif value < 1.0:
			costs.append(text)
			cut_values.append(value)
	var same := cut_values.size() > 1 and cut_values.all(func(v: float) -> bool: return v == cut_values[0])
	var short := "Others %s%d%%" % ["−", int(round(absf(float(cut_values[0]) - 1.0) * 100.0))] if same else " · ".join(costs)
	return [" · ".join(gains), Array(costs), short]


## The empire's focus totals against all Balanced: [MP per refill, Coin per day].
static func empire(session: LiveSession) -> Array:
	var mp := 0.0
	var coin := 0.0
	for row: Dictionary in D.rows(session):
		var focus := String(row["active"])
		if focus == "BALANCED":
			continue
		var mult: Array = D.MULT[focus]
		mp += float(row["manpower"]) - float(row["manpower"]) / float(mult[1])
		var per_day := float(row["gold"]) * 1440.0
		coin += per_day - per_day / float(mult[2])
	return [mp, coin]
