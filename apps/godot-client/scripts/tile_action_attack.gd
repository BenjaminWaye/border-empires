class_name TileActionAttack
extends RefCounted
## The attack rows of a rival's or an ally's tile, as the web builds them:
## Launch Attack's spawn-protection gate and manpower estimate
## (attackPreviewManpowerCostForTarget), "Attack Connected Region (N)"
## (client-tile-action-region-attack.ts, connectedEnemyRegionKeys), the truce
## gate and "Break Truce" (gateAttackRowsOnTruce, breakTruceAction) and an
## ally's Launch Attack (allyLaunchAttackAction), with the break-pact card
## they open (dispatchPactGatedAction, client-break-pact-sheet.ts).

const NO_ORIGIN := "No bordering origin tile or linked dock"
const SHIELDED := "Empire is under spawn protection"
const REGION_DETAIL := "Queue attacks across this visible connected enemy region from the edge inward."
const COURT_ARMISTICE := "Court armistice: no attacks until it ends"
const BREAKS_TRUCE_NOTE := "Breaks truce"
const ALLY_NOT_BORDERING := "That House doesn't border your territory or a linked dock"
## ATTACK_MANPOWER_LOSS_RANGE[..].max: a SETTLED target's fixed loss.
const SETTLED_LOSS := {"": 60, "PALISADE": 150, "FORT": 300, "TITANIUM_BASTION": 480, "THUNDER_BASTION": 960}
## FRONTIER_ATTACK_MUSTER_COST: a held FRONTIER tile's floor.
const FRONTIER_FLOOR := 15
## diplomacy-betrayal.ts.
const TRUCE_GRUDGE := 60
const TRUCE_REPUTATION := 10
const TRUCE_REPUTATION_CAP := 30
const PACT_WINDOW_DAYS := 7
const ALLIANCE_PENALTY := 10

var base: TileActions
## playerId -> shieldUntil (ms), from INIT playerStyles and PLAYER_STYLE.
var _shields := {}


func setup(actions: TileActions) -> void:
	base = actions
	for entry: Variant in base.session.init.get("playerStyles", []):
		_take_style(entry)
	base.session.raw.connect(func(type: String, body: Dictionary) -> void:
		if type == "PLAYER_STYLE":
			_take_style(body)
		elif type == "INIT":
			for entry: Variant in body.get("playerStyles", []):
				_take_style(entry))


func _take_style(entry: Variant) -> void:
	if entry is Dictionary and entry.get("shieldUntil") != null:
		_shields[String(entry.get("id", entry.get("playerId", "")))] = float(entry["shieldUntil"])


func shielded(owner: String) -> bool:
	return float(_shields.get(owner, 0.0)) > base.session.now_ms()


## The active truce with `owner` ({otherPlayerName, origin, endsAt}), or {}.
func truce_with(owner: String) -> Dictionary:
	var now := base.session.now_ms()
	for truce: Variant in base.session.social.get("activeTruces", []):
		if truce is Dictionary and float(truce.get("endsAt", 0)) > now:
			for key: String in ["otherPlayerId", "playerAId", "playerBId"]:
				if String(truce.get(key, "")) == owner:
					return truce
	return {}


func _pending_break(owner: String) -> Dictionary:
	var now := base.session.now_ms()
	for notice: Variant in SocialState.of(base.session).alliance_breaks:
		if notice is Dictionary and String(notice.get("otherPlayerId", "")) == owner and float(notice.get("endsAt", 0)) > now:
			return notice
	return {}


func _name(owner: String) -> String:
	var name := base.territory.empire_name(base.territory.empire_for(owner))
	return name if name != "" else owner.left(8)


## attackPreviewManpowerCostForTarget: "est. N manpower", or "" until the
## preview carries manpowerMin, winChance, atkEff and defEff.
static func estimate(state: Dictionary, preview: Dictionary, now_ms: float) -> String:
	if not bool(preview.get("valid", false)):
		return ""
	for field: String in ["manpowerMin", "winChance", "atkEff", "defEff"]:
		if not (preview.get(field) is float or preview.get(field) is int):
			return ""
	var loss := 0.0
	if String(state.get("ownershipState", "")) == "SETTLED":
		loss = SETTLED_LOSS.get(_fort_variant(state), 60)
	elif String(state.get("ownershipState", "")) == "FRONTIER" and float(state.get("captureHoldUntil", 0)) > now_ms:
		loss = FRONTIER_FLOOR
	else:
		var committed := float(preview["manpowerMin"])
		var chance := float(preview["winChance"])
		var on_win := maxf(10.0, committed * 0.16) if committed > 0 else 0.0
		var ratio := float(preview["defEff"]) / maxf(1.0, float(preview["atkEff"]))
		var on_loss := committed * minf(1.25, 0.6 + ratio * 0.35) if committed > 0 else 0.0
		loss = chance * on_win + (1.0 - chance) * on_loss
	return "est. %d manpower" % int(round(loss))


## defendingFortVariant.
static func _fort_variant(state: Dictionary) -> String:
	var fort: Variant = state.get("fort")
	if not (fort is Dictionary):
		return ""
	match String(fort.get("status", "")):
		"active":
			return String(fort.get("variant", ""))
		"under_construction":
			return String(fort.get("upgradingFrom", ""))
	return ""


## connectedEnemyRegionKeys: the visible same-owner land joined to `index`.
func region(index: int) -> Array:
	var world := base.world
	var session := base.session
	var root := session.tile(index)
	var owner := String(root.get("ownerId", ""))
	if world.terrain[index] != WorldData.TERRAIN_LAND or bool(root.get("fogged", false)) or owner == "" or owner == session.self_id:
		return []
	var seen := {index: true}
	var queue: Array = [index]
	var out: Array = []
	while not queue.is_empty():
		var at: int = queue.pop_front()
		out.append(at)
		var x := at % world.width
		var y := at / world.width
		for step: Vector2i in [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0)]:
			var next := world.index_of(posmod(x + step.x, world.width), posmod(y + step.y, world.height))
			if seen.has(next):
				continue
			seen[next] = true
			var tile := session.tile(next)
			if world.terrain[next] == WorldData.TERRAIN_LAND and session.tiles.has(next) and not bool(tile.get("fogged", false)) and String(tile.get("ownerId", "")) == owner:
				queue.append(next)
	out.sort()
	return out


## newcomerProtectionReason (client-newcomer-protection.ts): a new House's first town and AFC can't be taken for 48 hours.
static func newcomer_reason(state: Dictionary, now_ms: float) -> String:
	for key: String in ["afc", "town"]:
		var holder: Variant = state.get(key)
		var cover: Variant = holder.get("newcomerProtection") if holder is Dictionary else null
		if cover is Dictionary and String(cover.get("ownerId", "")) == String(state.get("ownerId", "")) and float(cover.get("until", 0)) > now_ms:
			return "New House: can't be taken for %s" % SocialTerms.remaining(float(cover["until"]), now_ms)
	return ""


## Launch Attack (+ the region row) on a rival's land, before the truce gate.
func rival_rows(index: int, owner: String) -> Array:
	var reachable := base._own_neighbor(index) >= 0
	var shield := owner != "" and not owner.begins_with("barbarian") and shielded(owner)
	var why := SHIELDED if shield else NO_ORIGIN
	var newcomer := newcomer_reason(base.session.tile(index), base.session.now_ms())
	if newcomer != "":
		shield = true
		why = newcomer
	var out: Array = [base._row("attack", "Launch Attack", "", "act", "" if reachable and not shield else why)]
	# Only the legacy "barbarian" id skips the region row (client-tile-action-logic.ts); Insurgents ("barbarian-1") get it.
	if owner == "barbarian":
		return out
	var keys := region(index)
	if keys.size() > 1:
		var row := base._row("attack_connected_region", "Attack Connected Region (%d)" % keys.size(), "", "act", "" if reachable and not shield else why)
		row["description"] = REGION_DETAIL
		var state := base.session.tile(index)
		if reachable and not shield and (String(state.get("ownershipState", "")) == "SETTLED" or float(state.get("captureHoldUntil", 0)) > base.session.now_ms()):
			row["in_attack_sheet"] = true
		out.append(row)
	return out


## breakTruceAction.
func break_truce_row(owner: String) -> Array:
	var truce := truce_with(owner)
	if truce.is_empty():
		return []
	var court := String(truce.get("origin", "")) == "court"
	return [base._row("break_truce", "Break Truce", "Locks you out of new truces for 24h", "act", "Court armistices cannot be broken" if court else "")]


## allyLaunchAttackAction.
func ally_row(index: int, owner: String) -> Dictionary:
	if base._own_neighbor(index) < 0:
		return base._row("attack", "Launch Attack", "", "act", ALLY_NOT_BORDERING)
	var pending := _pending_break(owner)
	if not pending.is_empty():
		var row := base._row("attack", "Launch Attack", "", "act", "Oath ends in %s; attack after that" % SocialTerms.remaining(float(pending["endsAt"]), base.session.now_ms()))
		row["description"] = "Oath is breaking"
		return row
	var open := base._row("attack", "Launch Attack")
	open["description"] = "Bound by fealty: attacking means breaking the oath (24h notice)"
	open["pact"] = "ally"
	return open


## gateAttackRowsOnTruce, run after the orders helper filled the attack
## rows (it rewrites their notes): a truce turns them into "Breaks truce",
## a Court armistice greys them; an ally's row keeps its own reason.
func gate(index: int, rows: Array) -> void:
	var owner := String(base.session.tile(index).get("ownerId", ""))
	if owner == "" or owner == base.session.self_id or owner.begins_with("barbarian"):
		return
	if owner in base.session.social.get("allies", []):
		var fresh := ally_row(index, owner)
		for row: Dictionary in rows:
			if row["id"] == "attack":
				row.merge(fresh, true)
				if not fresh.has("pact"):
					row.erase("pact")
		return
	var truce := truce_with(owner)
	if truce.is_empty():
		return
	for row: Dictionary in rows:
		if not (String(row["id"]) in ["attack", "attack_connected_region"]) or bool(row.get("disabled", false)):
			continue
		if String(truce.get("origin", "")) == "court":
			row["disabled"] = true
			row["reason"] = COURT_ARMISTICE
			row["description"] = "Court armistice"
		else:
			row["detail"] = BREAKS_TRUCE_NOTE
			row["breaks_truce"] = true
			row["pact"] = "truce"
			row["description"] = "Truce with %s: attacking means breaking it first" % String(truce.get("otherPlayerName", _name(owner)))


## dispatchPactGatedAction: Launch Attack / the region row on an ally or a
## truced House, and Break Truce, open the break-pact card. False when the
## caller should launch as usual.
func run(index: int, id: String, confirm: OrdersSelectConfirm, hud: Hud) -> bool:
	var owner := String(base.session.tile(index).get("ownerId", ""))
	if owner == "" or owner == base.session.self_id or owner.begins_with("barbarian"):
		return false
	var attack := id in ["attack", "attack_connected_region"]
	if not attack and id != "break_truce":
		return false
	var name := _name(owner)
	var session := base.session
	if attack and owner in session.social.get("allies", []):
		var pending := _pending_break(owner)
		if not pending.is_empty():
			hud.hide_tile()
			hud.toast("Your oath of fealty with %s is already breaking. You can attack them in %s." % [name, SocialTerms.remaining(float(pending["endsAt"]), session.now_ms())], "", "warn")
			return true
		confirm.show_card("Break your oath with %s?" % name, "%s is bound to you by fealty, and liege and sworn House can't attack each other." % name, [
			"Your oath of fealty with %s will be broken in 24 hours. Until then it holds." % name,
			"You can attack %s once the 24 hours have passed. No attack or muster flag is queued now." % name,
			"%s is told right away that you are breaking the oath." % name,
			"If %s is an AI ruler, it thinks less of you: −%d opinion for %d days." % [name, ALLIANCE_PENALTY, PACT_WINDOW_DAYS],
		], "Break Oath", func() -> void: session.send("ALLIANCE_BREAK", {"targetPlayerId": owner}))
		return true
	var truce := truce_with(owner)
	if truce.is_empty():
		# Never break without the card; the menu may be stale (truce just ended).
		if not attack:
			hud.toast("No active truce with %s." % name, "", "warn")
		return not attack
	hud.hide_tile()
	if String(truce.get("origin", "")) == "court":
		hud.toast("%s with %s." % [COURT_ARMISTICE, String(truce.get("otherPlayerName", name))], "", "warn")
		return true
	var other := String(truce.get("otherPlayerName", name))
	confirm.show_card("Break truce with %s?" % other, "You have a truce with %s. To attack them you must break it first." % other if attack else "Breaking the truce with %s has consequences." % other, [
		"The truce with %s ends immediately and you can attack them." % other,
		"You can't make or accept new truces for 24 hours.",
		"Every other AI ruler thinks less of you: −%d opinion for %d days per broken truce (up to −%d)." % [TRUCE_REPUTATION, PACT_WINDOW_DAYS, TRUCE_REPUTATION_CAP],
		"If %s is an AI ruler, it holds a grudge for the rest of the Sector Contest (−%d opinion) and will never bind itself by oath to you." % [other, TRUCE_GRUDGE],
		"The broken truce is shown on your profile for the rest of the Sector Contest.",
	], "Break Truce", func() -> void: session.send("TRUCE_BREAK", {"targetPlayerId": owner}))
	return true
