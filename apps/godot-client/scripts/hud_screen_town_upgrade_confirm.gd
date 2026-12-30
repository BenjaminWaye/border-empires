class_name HudScreenTownUpgradeConfirm
extends RefCounted
## Asks before a town tier upgrade is sent, and says when it has landed
## (client-town-tier-upgrade-confirm.ts, client-town-tier-upgrade-result.ts).
## The sheet lists the coin, the FOOD slot and the Unruly penalty when the
## next tier would be short of sedative biota. The result is a map marker,
## plus a note on the Town screen, which usually covers the map; its Unruly
## part is the forecast the player confirmed, because the player update after
## the upgrade still lists the town at its old tier.

const Rules := preload("res://scripts/hud_screen_town_upgrade_rules.gd")
const FORECAST_TTL_MS := 120000.0
const NOTE_MS := 30000.0
const MAX_ENTRIES := 16

## tile index -> {short, at}, and tile index -> {label, until}: oldest first, at most MAX_ENTRIES.
static var _forecasts := {}
static var _notes := {}


## {title, subtitle, lines, short, tier, owner}; {} when the tile is no town with a next tier.
static func sheet(session: LiveSession, index: int) -> Dictionary:
	var tile := session.tile(index)
	var town: Variant = tile.get("town")
	if not (town is Dictionary):
		return {}
	var tier := String(town.get("populationTier", ""))
	var target := String(Rules.NEXT_TIER.get(tier, ""))
	if target == "":
		return {}
	var state := BuildCatalogState.new(session)
	var hall := Rules.has_hall(state, index)
	var short := Rules.forecast(state, index, target)
	var lines: Array = ["%d coin%s" % [Rules.gold(target, hall), " (Census Hall −%d%%)" % Rules.hall_percent() if hall else ""], "Upkeep %d → %d coin a day" % [HudScreenTownsData.upkeep_per_day(tier), HudScreenTownsData.upkeep_per_day(target)], "1 more FOOD slot, for good"]
	if not HudScreenTownsData.number(town.get("population")):
		lines.append("Population not loaded: the server checks it")
	if not short.is_empty():
		lines.append(HudScreenTownUpgrade.warning(tier, target, _biota(session, state.xy(index)), short))
	var name := _name(tile)
	return {
		"title": "Upgrade %s to %s?" % [name if name != "" else HudScreenTownText.tier_label(tier), HudScreenTownText.tier_label(target)],
		"subtitle": "At (%d, %d)." % [state.xy(index).x, state.xy(index).y],
		"lines": lines, "short": short, "tier": tier, "owner": String(tile.get("ownerId", "")),
	}


static func _biota(session: LiveSession, at: Vector2i) -> Dictionary:
	var breakdown: Variant = session.player.get("manpowerBreakdown")
	var list: Variant = breakdown.get("biotaTowns") if breakdown is Dictionary else null
	for entry: Variant in list if list is Array else []:
		if entry is Dictionary and String(entry.get("tileKey", "")) == "%d,%d" % [at.x, at.y]:
			return entry
	return {}


static func _name(tile: Dictionary) -> String:
	var town: Variant = tile.get("town")
	var name: Variant = town.get("name") if town is Dictionary else null
	return String(name) if name is String else String(tile.get("townName", ""))


## Shows the sheet through `show` (OrdersSelectConfirm.show_card). On Upgrade
## the town is read again: changed tier or owner sends nothing and says so;
## a changed price or risk asks again with the new figures.
static func ask(session: LiveSession, index: int, show: Callable, send: Callable) -> void:
	var asked := sheet(session, index)
	if asked.is_empty():
		_changed(show)
		return
	show.call(asked["title"], asked["subtitle"], asked["lines"], "Upgrade", func() -> void:
		var now := sheet(session, index)
		if now.is_empty() or now["tier"] != asked["tier"] or now["owner"] != asked["owner"]:
			_changed(show)
		elif now["lines"] != asked["lines"]:
			ask(session, index, show, send)
		else:
			remember(index, asked["short"], session.now_ms())
			send.call())


static func _changed(show: Callable) -> void:
	show.call("Town changed", "Check again.", [], "OK", func() -> void: pass)


static func _keep(book: Dictionary, index: int, value: Dictionary) -> void:
	book.erase(index)
	book[index] = value
	while book.size() > MAX_ENTRIES:
		book.erase(book.keys()[0])


static func remember(index: int, short: Dictionary, now: float) -> void:
	_keep(_forecasts, index, {"short": short, "at": now})


## "Aelwatch is now a City", plus "· Unruly: 0 of 1 biota" or "· biota short by 1".
static func result_label(town_name: String, tier: String, short: Dictionary) -> String:
	var tail := ""
	if not short.is_empty():
		tail = " · biota short by %d" % short["short_by"] if short["kind"] == "shared" else " · Unruly: %d of %d biota" % [short["received"], short["needed"]]
	return "%s is now a %s%s" % [town_name if town_name != "" else "Your town", HudScreenTownText.tier_label(tier), tail]


## The upgrade landed: keeps the Town screen's note and returns the map marker's label.
static func announce(session: LiveSession, index: int, tier: String) -> String:
	var now := session.now_ms()
	var confirmed: Dictionary = _forecasts.get(index, {})
	_forecasts.erase(index)
	# Upgraded from another device: forecast from the town as we have it.
	var fresh := not confirmed.is_empty() and now - float(confirmed["at"]) <= FORECAST_TTL_MS
	var short: Dictionary = confirmed["short"] if fresh else Rules.forecast(BuildCatalogState.new(session), index, tier)
	var label := result_label(_name(session.tile(index)), tier, short)
	_keep(_notes, index, {"label": label, "until": now + NOTE_MS})
	return label


## The Town screen's result line while it is fresh, else "".
static func note(index: int, now: float) -> String:
	var kept: Dictionary = _notes.get(index, {})
	if kept.is_empty():
		return ""
	if float(kept["until"]) > now:
		return String(kept["label"])
	_notes.erase(index)
	return ""
