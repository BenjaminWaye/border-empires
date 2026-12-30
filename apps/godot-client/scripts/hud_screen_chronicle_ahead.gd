class_name HudScreenChronicleAhead
extends RefCounted
## The Chronicle's Ahead tab data: decisions worth making now
## (client-visit-agenda.ts) and what will happen while away
## (client-visit-forecast.ts), read from the live session.

const AGENDA_ORDER := ["manpower_full", "waystation", "town_ungarrisoned", "town_unfed", "town_upgrade", "manifest", "afc_upgrade", "manpower_near_full", "slots_idle", "town_upgrade_saving"]
const AGENDA_CAP := 5
const TOWN_CAP := 3
const FLAG_CAP := 3
const MIN_RETURN_MS := 15.0 * 60000.0
const MANIFEST_MAX_MS := 3.0 * 86400000.0
const RETURN_REASON := {
	"builds": "your slots are free again", "manpower_batch": "the next manpower batch lands", "manpower_full": "manpower is full", "town_ready": "a town can be upgraded",
	"manifest": "you can afford your next Manifest", "hold_own": "your hold is about to complete", "hold_rival": "a rival's hold is about to complete", "truce_end": "a truce ends",
}
const BUILD_KEYS := ["fort", "observatory", "siegeBattery", "economicStructure"]


static func _count(value: float) -> String:
	return HudScreenBase.num(value)


static func _duration(ms: float) -> String:
	var minutes := maxi(1, int(ceil(ms / 60000.0)))
	if minutes < 60:
		return "%dm" % minutes
	return "%dh" % (minutes / 60) if minutes % 60 == 0 else "%dh %dm" % [minutes / 60, minutes % 60]


## "45s", "12m", "3h 20m", "2d 4h".
static func format_ahead(ms: float) -> String:
	var seconds := int(ceil(maxf(0.0, ms) / 1000.0))
	if seconds < 60:
		return "%ds" % maxi(1, seconds)
	var minutes := int(ceil(seconds / 60.0))
	if minutes < 60:
		return "%dm" % minutes
	if minutes < 24 * 60:
		return "%dh" % (minutes / 60) if minutes % 60 == 0 else "%dh %dm" % [minutes / 60, minutes % 60]
	var hours := int(round(minutes / 60.0))
	return "%dd" % (hours / 24) if hours % 24 == 0 else "%dd %dh" % [hours / 24, hours % 24]


static func _list(value: Variant) -> Array:
	return value if value is Array else []


static func _batch(player: Dictionary) -> float:
	var amount: Variant = player.get("nextManpowerBatchAmount")
	return float(amount) if HudScreenTownsData.number(amount) else -1.0


static func _town_item(kind: String, towns: Array, title: String, sub: String, many: String) -> Variant:
	if towns.is_empty():
		return null
	if towns.size() == 1:
		return {"kind": kind, "title": title, "sub": sub, "focus": int(towns[0]["index"])}
	var names := PackedStringArray()
	for town: Dictionary in towns.slice(0, 3):
		names.append(String(town["name"]))
	var shown := ", ".join(names)
	return {"kind": kind, "title": many, "sub": ("%s and %d more" % [shown, towns.size() - 3] if towns.size() > 3 else shown), "open": "Towns"}


## Why an upgrade is not worth doing now (it would leave the town Unruly), else `have`.
static func upgrade_note(session: LiveSession, row: Dictionary, have: String) -> String:
	var target := String(row["town"]["nextPopulationTierUpgrade"].get("targetTier", ""))
	var warning := HudScreenTownUpgradeRules.short_warning(HudScreenTownUpgradeRules.forecast(BuildCatalogState.new(session), int(row["index"]), target))
	return warning if warning != "" else have


## Rows {kind, title, sub, focus (tile index) | open (screen)}, most urgent first.
## `slots_row`: also look for somewhere to use a free development slot (slow: it reads towns' build lists).
static func agenda(session: LiveSession, rows: Array, slots_row := true) -> Array:
	var player := session.player
	var now := session.now_ms()
	var current := float(player.get("manpower", 0))
	var cap := float(player.get("manpowerCap", 0))
	var gold := floorf(float(player.get("gold", 0)))
	var have := "you have %s" % _count(gold)
	var items: Array = []
	var until_batch := maxf(0.0, HudScreenTownsData.next_refill_at(session.self_id, now) - now)
	var when := " in %s" % _duration(until_batch)
	var batch := _batch(player)
	var full_batch := float(player.get("manpowerRegenPerMinute", 0)) * 240.0
	if current > cap:
		items.append({"kind": "manpower_full", "title": "+%s manpower bonus" % _count(current - cap), "sub": "Refill resumes below %s" % _count(cap), "open": "manpower"})
	elif current >= cap:
		items.append({"kind": "manpower_full", "title": "Manpower is full", "sub": "The next batch%s adds nothing until you spend some" % when, "open": "manpower"})
	elif batch >= 0.0 and batch >= cap - current and full_batch - (cap - current) >= 1.0:
		items.append({"kind": "manpower_near_full", "title": "Manpower is nearly full", "sub": "The next batch%s fills it: spend some first so none is lost" % when, "open": "manpower"})
	var ungarrisoned: Array = []
	var unfed: Array = []
	var upgradable: Array = []
	for row: Dictionary in rows:
		var town: Dictionary = row["town"]
		var tier := String(town.get("populationTier", ""))
		var settled := String(session.tiles.get(int(row["index"]), {}).get("ownershipState", "")) == "SETTLED"
		var hungry: bool = settled and tier != "SETTLEMENT" and town.get("isFed") == false and float(town.get("goldPerMinute", 0)) <= 0.001
		var upgrade: Variant = town.get("nextPopulationTierUpgrade")
		if not bool(row["garrisoned"]):
			ungarrisoned.append(row)
		elif hungry:
			unfed.append(row)
		if settled and tier != "SETTLEMENT" and upgrade is Dictionary and upgrade.get("available") == true and bool(row["garrisoned"]) and not hungry:
			upgradable.append(row)
	var slots: Variant = player.get("resourceSlots")
	var food_free := 0.0
	if slots is Dictionary:
		food_free = float(HudScreenBase.as_dict(slots.get("supply")).get("FOOD", 0)) - float(HudScreenBase.as_dict(slots.get("demand")).get("FOOD", 0))
	var has_food := food_free >= 1.0
	var cost_of := func(row: Dictionary) -> float: return float(row["town"]["nextPopulationTierUpgrade"].get("goldCost", 0))
	var tier_of := func(row: Dictionary) -> String: return String(HudScreenTownsData.TIER_LABELS.get(String(row["town"]["nextPopulationTierUpgrade"].get("targetTier", "")), "City"))
	# One that would turn the town Unruly pays nothing yet, so it is not worth doing now.
	var affordable: Array = upgradable.filter(func(row: Dictionary) -> bool: return has_food and upgrade_note(session, row, "") == "" and cost_of.call(row) <= gold)
	var waiting: Array = upgradable.filter(func(row: Dictionary) -> bool: return not affordable.has(row))
	var unopened: Array = session.waystation_tiles.keys().filter(func(index: int) -> bool:
		var tile: Dictionary = session.tiles[index]
		return tile.get("waystation") is Dictionary and tile["waystation"].get("activated") != true and String(tile.get("ownerId", "")) == session.self_id and String(tile.get("visibilityState", "VISIBLE")) != "FOGGED")
	if not unopened.is_empty():
		items.append({"kind": "waystation", "title": "A Waystation is unopened" if unopened.size() == 1 else "%d Waystations are unopened" % unopened.size(), "sub": "Activate it for its reward", "focus": unopened[0]})
	if not ungarrisoned.is_empty():
		items.append(_town_item("town_ungarrisoned", ungarrisoned, "%s is not garrisoned" % ungarrisoned[0]["name"], "It earns no Coin and does not grow until you garrison it", "%d towns are not garrisoned" % ungarrisoned.size()))
	if not unfed.is_empty():
		items.append(_town_item("town_unfed", unfed, "%s is unfed" % unfed[0]["name"], "It earns no Coin and does not grow until it gets FOOD", "%d towns are unfed" % unfed.size()))
	if not affordable.is_empty():
		items.append(_town_item("town_upgrade", affordable, "%s can become a %s" % [affordable[0]["name"], tier_of.call(affordable[0])], "%s Coin · %s" % [_count(cost_of.call(affordable[0])), have], "%d towns can be upgraded" % affordable.size()))
	if session.current_research == null:
		for tech: Variant in session.tech_catalog:
			if not (tech is Dictionary) or session.has_tech(String(tech.get("id", ""))) or tech.get("lockedReason") != null:
				continue
			var needs: Dictionary = HudScreenBase.as_dict(tech.get("requirements"))
			var choice := session.tech_choices.has(tech.get("id")) if not session.tech_choices.is_empty() else _list(tech.get("prereqIds")).all(func(id: Variant) -> bool: return session.has_tech(String(id)))
			if not (choice or needs.get("canResearch") == true):
				continue
			var can_pay: bool = needs["canResearch"] if needs.get("canResearch") is bool else gold >= float(needs.get("gold", 0))
			if can_pay and float(needs.get("gold", 0)) <= gold:
				items.append({"kind": "manifest", "title": "A Manifest can be commissioned", "sub": "%s Coin · %s" % [_count(float(needs.get("gold", 0))), have], "open": "Manifest"})
				break
	# client-visit-agenda.ts afc_upgrade: the count the AFC bubble's badge uses (hud_right.gd).
	var afc_ready := HudScreenAfcText.ready_count(session, session.domain_choices, "", String(player.get("afcUpgradeRuleset", session.init.get("afcUpgradeRuleset", ""))), player.get("afcUpgradeInstallAllowed", session.init.get("afcUpgradeInstallAllowed")))
	if afc_ready > 0:
		items.append({"kind": "afc_upgrade", "title": "An AFC upgrade is ready" if afc_ready == 1 else "%d AFC upgrades are ready" % afc_ready, "sub": "Choose at your landing base", "open": "AFC"})
	var limit := int(player.get("developmentProcessLimit", 3))
	var busy := mini(int(player.get("activeDevelopmentProcessCount", 0)), limit)
	var queued := _list(player.get("devQueue")).size() + _list(player.get("autoSettlementQueue")).size()
	if slots_row and limit - busy > 0 and queued == 0 and current >= float(player.get("settleManpowerCost", 20)):
		var free := limit - busy
		# Only with somewhere to use a slot, and the row goes there.
		var target := BuildCatalogSlotTarget.find(session, rows)
		if not target.is_empty():
			items.append({"kind": "slots_idle", "title": "Your development slots are idle" if busy == 0 else "%d of %d development slots %s free" % [free, limit, "is" if free == 1 else "are"], "sub": target["sub"], "focus": target["focus"]})
	if not waiting.is_empty():
		var first: Dictionary = waiting[0]
		var parts := PackedStringArray()
		if cost_of.call(first) > gold:
			parts.append("%s Coin · %s" % [_count(cost_of.call(first)), have])
		if not has_food:
			parts.append("a free FOOD slot")
		var warning := upgrade_note(session, first, "")
		var short_of_biota := waiting.filter(func(row: Dictionary) -> bool: return upgrade_note(session, row, "") != "").size()
		items.append(_town_item("town_upgrade_saving", waiting, "%s is big enough to become a %s" % [first["name"], tier_of.call(first)], warning if warning != "" else "Needs %s" % " and ".join(parts),
			"%d towns are big enough to upgrade%s" % [waiting.size(), " once they have biota" if short_of_biota == waiting.size() else " once their needs are met" if short_of_biota > 0 else " once you have the Coin" if has_food else " once a FOOD slot is free"]))
	items.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return AGENDA_ORDER.find(a["kind"]) < AGENDA_ORDER.find(b["kind"]))
	return items.slice(0, AGENDA_CAP)


static func _at(session: LiveSession, index: int) -> String:
	return "(%d, %d)" % [index % session.world.width, index / session.world.width]


## manifestAffordableInMs: time until the coin for the next open Manifest is
## there; -1 when it already is, none is open, or it is over three days off.
static func manifest_affordable_in(session: LiveSession) -> float:
	if session.current_research != null:
		return -1.0
	var cost := INF
	for tech: Variant in session.tech_catalog:
		if tech is Dictionary and HudScreenManifestData.state_of(tech, _list(session.player.get("techIds")), session.tech_choices) == "available":
			cost = minf(cost, float(HudScreenBase.as_dict(tech.get("requirements")).get("gold", 0)))
	var short := cost - floorf(float(session.player.get("gold", 0)))
	var net := float(session.player.get("incomePerMinute", 0)) - float(HudScreenBase.as_dict(session.player.get("upkeepPerMinute")).get("gold", 0))
	if is_inf(cost) or short <= 0.0 or net <= 0.0:
		return -1.0
	var wait := ceilf(short / net) * 60000.0
	return wait if wait <= MANIFEST_MAX_MS else -1.0


## {items: [{kind, text, in (ms, -1 none), focus | open}], return_in, reason}.
static func forecast(session: LiveSession, rows: Array, game: LiveGame) -> Dictionary:
	var player := session.player
	var me := session.self_id
	var now := session.now_ms()
	var items: Array = []
	var flags: Array = []
	var running: Array = []
	for index: int in session.tiles:
		var state: Dictionary = session.tiles[index]
		if String(state.get("ownerId", "")) != me:
			continue
		var muster: Variant = state.get("muster")
		if muster is Dictionary and String(muster.get("ownerId", me)) == me and String(muster.get("mode", "HOLD")) != "HOLD":
			flags.append([index, muster])
		for key: String in BUILD_KEYS:
			var overlay: Variant = state.get(key)
			if overlay is Dictionary and String(overlay.get("status", "")) == "under_construction" and HudScreenTownsData.number(overlay.get("completesAt")):
				var type := String(HudScreenBase.pick(overlay, ["type", "variant"], key))
				running.append([String(game.actions.structure_name(type)) if game != null and game.actions != null else HudScreenBase.words(type), index, maxf(0.0, float(overlay["completesAt"]) - now)])
	flags.sort_custom(func(a: Array, b: Array) -> bool: return int(a[0]) % session.world.width < int(b[0]) % session.world.width)
	for entry: Array in flags.slice(0, FLAG_CAP):
		var muster: Dictionary = entry[1]
		var fighting := ", fighting at (%d, %d)" % [int(muster["fightX"]), int(muster["fightY"])] if bool(muster.get("inFlight", false)) and muster.has("fightX") else ""
		var text := "Flag %s is advancing on nearby enemies%s" % [_at(session, entry[0]), fighting]
		if String(muster.get("mode", "")) == "MARCH" and muster.has("targetX"):
			text = "Flag %s is marching on (%d, %d)%s" % [_at(session, entry[0]), int(muster["targetX"]), int(muster["targetY"]), fighting]
		items.append({"kind": "flags", "text": text, "in": -1.0, "focus": int(entry[0])})
	if flags.size() > FLAG_CAP:
		var more := flags.size() - FLAG_CAP
		items.append({"kind": "flags", "text": "%d more flag%s marching or advancing" % [more, " is" if more == 1 else "s are"], "in": -1.0})
	# client-visit-forecast-state.ts ownAttacksUnderway: own attacks sent and not yet landed, once per target.
	# ownAttacksUnderway: in flight (and dispatched from flags), plus attacks parked on a flag.
	var orders: Orders = game.orders if game != null else null
	var sent_list: Dictionary = orders.state.captures if orders != null else session.actions
	var targets := {}
	for id: String in sent_list:
		var sent: Dictionary = sent_list[id]
		if String(sent.get("type", "ATTACK")) != "EXPAND" and float(sent.get("resolvesAt", 0)) > now:
			targets[int(sent.get("target", -1))] = true
	if orders != null:
		for parked: Dictionary in orders.gate.pending:
			targets[int(parked.get("target", -1))] = true
	if not targets.is_empty():
		items.append({"kind": "attacks", "text": "%s attack%s under way" % [_count(targets.size()), " is" if targets.size() == 1 else "s are"], "in": -1.0})
	for settle: Variant in _list(player.get("pendingSettlements")):
		if settle is Dictionary and settle.has("x") and HudScreenTownsData.number(HudScreenBase.pick(settle, ["resolvesAt", "completesAt"])):
			running.append(["Garrison", session.world.index_of(int(settle["x"]), int(settle["y"])), maxf(0.0, float(HudScreenBase.pick(settle, ["resolvesAt", "completesAt"])) - now)])
	if running.size() == 1:
		var only: Array = running[0]
		items.append({"kind": "builds", "text": "%s at %s %s" % [only[0], _at(session, only[1]), "finishes in %s" % format_ahead(only[2]) if float(only[2]) > 0.0 else "is finishing"], "in": float(only[2]), "focus": int(only[1])})
	elif running.size() > 1:
		var last := 0.0
		for slot: Array in running:
			last = maxf(last, float(slot[2]))
		items.append({"kind": "builds", "text": "%d builds and garrisons finish within %s" % [running.size(), format_ahead(last)], "in": last})
	var queued := _list(player.get("devQueue")).size()
	if queued > 0:
		items.append({"kind": "queue", "text": "%s more queued: each starts when a slot is free" % _count(queued), "in": -1.0})
	var waypoints := _list(player.get("waypointQueue"))
	if not waypoints.is_empty():
		var total := waypoints.size()
		var waiting := waypoints.filter(func(entry: Variant) -> bool: return entry is Dictionary and bool(entry.get("pausedForManpower", false))).size()
		var note := " (%s)" % ("waiting for manpower" if waiting == total else "%d waiting for manpower" % waiting) if waiting > 0 else ""
		items.append({"kind": "expansions", "text": "%d queued expansion%s claiming toward %s%s" % [total, " keeps" if total == 1 else "s keep", "its target" if total == 1 else "their targets", note], "in": -1.0})
	var current := float(player.get("manpower", 0))
	var cap := float(player.get("manpowerCap", 0))
	if current < cap:
		var until_batch := maxf(0.0, HudScreenTownsData.next_refill_at(me, now) - now)
		var batch := _batch(player)
		var room := cap - current
		var per_refill := float(player.get("manpowerRegenPerMinute", 0)) * 240.0
		var full_in := -1.0
		# With no batch figure from the server, the next batch is taken as a full one.
		var first := batch if batch >= 0.0 else per_refill
		if first >= room:
			full_in = until_batch
		elif per_refill > 0.0:
			full_in = until_batch + ceilf((room - first) / per_refill) * HudScreenTownsData.REFILL_WINDOW_MS
		if batch > 0.0 and not (full_in >= 0.0 and full_in <= until_batch):
			items.append({"kind": "manpower_batch", "text": "Next manpower batch +%s in %s" % [_count(minf(batch, room)), format_ahead(until_batch)], "in": until_batch})
		if full_in >= 0.0:
			items.append({"kind": "manpower_full", "text": "Manpower full in %s" % format_ahead(full_in), "in": full_in})
	var manifest_in := manifest_affordable_in(session)
	if manifest_in > 0.0:
		items.append({"kind": "manifest", "text": "Coin for your next Manifest in about %s" % format_ahead(manifest_in), "in": manifest_in, "open": "Manifest"})
	var ready: Array = []
	for row: Dictionary in rows:
		var town: Dictionary = row["town"]
		var upgrade: Variant = town.get("nextPopulationTierUpgrade")
		if not (upgrade is Dictionary) or upgrade.get("available") == true or bool(row["paused"]) or String(session.tiles.get(int(row["index"]), {}).get("ownershipState", "")) != "SETTLED":
			continue
		var growth := float(town.get("populationGrowthPerMinute", 0))
		var remaining := float(upgrade.get("requiredPopulation", 0)) - float(town.get("population", 0))
		if growth > 0.0 and remaining > 0.0:
			ready.append([remaining / growth * 60000.0, row, String(HudScreenTownsData.TIER_LABELS.get(String(upgrade.get("targetTier", "")), "City"))])
	ready.sort_custom(func(a: Array, b: Array) -> bool: return float(a[0]) < float(b[0]))
	for entry: Array in ready.slice(0, TOWN_CAP):
		items.append({"kind": "town_ready", "text": "%s can be upgraded to %s in about %s" % [entry[1]["name"], entry[2], format_ahead(entry[0])], "in": float(entry[0]), "focus": int(entry[1]["index"])})
	var imminent := false
	for objective: Variant in session.season_victory:
		if not (objective is Dictionary) or objective.get("conditionMet") != true or not HudScreenTownsData.number(objective.get("holdRemainingSeconds")) or float(objective["holdRemainingSeconds"]) <= 0.0:
			continue
		var left := float(objective["holdRemainingSeconds"]) * 1000.0
		imminent = imminent or left < MIN_RETURN_MS
		if String(objective.get("leaderPlayerId", "")) == me:
			items.append({"kind": "hold_own", "text": "Your %s hold wins the Sector Contest in %s if it stands" % [objective.get("name", ""), format_ahead(left)], "in": left, "open": "Ranks"})
		else:
			var holder := String(objective.get("leaderName", ""))
			items.append({"kind": "hold_rival", "text": "%s's %s hold wins the Sector Contest in %s unless it is broken" % [holder if holder != "" else "A rival", objective.get("name", ""), format_ahead(left)], "in": left, "open": "Ranks"})
	for truce: Variant in _list(session.social.get("activeTruces")):
		if truce is Dictionary and float(truce.get("endsAt", 0)) > now:
			items.append({"kind": "truce_end", "text": "Truce with %s ends in %s" % [truce.get("otherPlayerName", ""), format_ahead(float(truce["endsAt"]) - now)], "in": float(truce["endsAt"]) - now, "open": "Diplomacy"})
	for i: int in items.size():
		items[i]["order"] = i
	items.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var left := float(a["in"]) if float(a["in"]) >= 0.0 else INF
		var right := float(b["in"]) if float(b["in"]) >= 0.0 else INF
		return left < right if left != right else int(a["order"]) < int(b["order"]))
	var out := {"items": items, "return_in": -1.0, "reason": ""}
	if not imminent:
		for item: Dictionary in items:
			if float(item["in"]) >= MIN_RETURN_MS and RETURN_REASON.has(item["kind"]) and (item["kind"] != "builds" or queued == 0):
				out["return_in"] = float(item["in"])
				out["reason"] = RETURN_REASON[item["kind"]]
				break
	return out
