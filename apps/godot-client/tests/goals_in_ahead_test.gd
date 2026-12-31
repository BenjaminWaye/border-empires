class_name GoalsInAheadTest
extends RefCounted
## House Charges on the Ahead tab, and the facts the clients now state, against
## the web's own cases (client-hud-v2-chronicle-charges.test.ts,
## client-launch-tile-risk.test.ts, client-hud-v2-coin-clock.test.ts,
## client-hud-v2-chronicle-headline.test.ts, client-scout-drone-explore-r3.test.ts).

const HOUR := 3600000.0
const HOUSE_CHARGES := {"dealtAt": 0, "choiceClosesAt": 0}


static func _charge(over := {}) -> Dictionary:
	return {"id": "c1", "kind": "SURVEY", "title": "Garrison of Varn", "rarity": "COMMON", "kept": true, "held": false, "size": 12, "areaTiles": 40,
		"searchCircle": {"x": 1, "y": 1, "radius": 5}, "targets": []}.merged(over, true)


static func run(check: Callable) -> void:
	_launch_tile(check)
	_coin_clock(check)
	_heading(check)
	_scout(check)
	var advance: Array = OrdersSheet.CHOICES.filter(func(row: Array) -> bool: return row[0] == "advance")[0]
	check.call(String(advance[2]).ends_with("then holds. Works while you are away, until the flag is 2 days old."), "Clear nearby says it works while away")


class Launch extends OrdersLaunch:
	func origin_for(_target: int) -> int:
		return 21


class Confirm extends OrdersSelectConfirm:
	func removal_target(state: Dictionary) -> Array:
		return ["ANCILLARY_DEPOT", "Ancillary Depot", 0.0] if state.has("economicStructure") else []


static func _launch_tile(check: Callable) -> void:
	var world := WorldData.new()
	world.width = 20
	world.height = 20
	var live := LiveSession.new()
	live.self_id = "me"
	live.tiles[22] = {"ownerId": "foe", "ownershipState": "SETTLED"}
	var launch := Launch.new()
	launch.session = live
	var orders := Orders.new()
	launch.orders = orders
	orders.state = OrdersState.new()
	orders.state.session = live
	orders.state.world = world
	orders.select = OrdersSelect.new()
	orders.select.confirm = Confirm.new()
	var says := func(tile: Dictionary) -> String:
		live.tiles[21] = {"ownerId": "me"}.merged(tile)
		return launch._risk_line(22, 0.4)
	var depot := {"economicStructure": {"type": "ANCILLARY_DEPOT", "ownerId": "me"}}
	check.call(says.call(depot) == "If beaten back, you lose Ancillary Depot (1, 1) · a fort there prevents it", "the attack warning names the building: %s" % says.call(depot))
	check.call(says.call({"town": {"name": "Varn"}}).contains("you lose Varn (1, 1)") and says.call({"afc": {}}).contains("you lose your AFC (1, 1)"), "and the town or AFC")
	check.call(says.call({}) == "If beaten back, you lose (1, 1) · a fort there prevents it", "bare land keeps its line")
	check.call(says.call(depot.merged({"fort": {"ownerId": "me", "status": "active"}})) == "", "a fort holds the tile")
	orders.select.confirm.free()
	orders.select.free()
	orders.state.free()
	orders.free()
	launch.free()
	live.client.free()
	live.free()


static func _coin_clock(check: Callable) -> void:
	# Friday 1 Jan 2027, 14:03 on this machine's clock.
	var bias := float(Time.get_time_zone_from_system().get("bias", 0)) * 60000.0
	var friday := Time.get_unix_time_from_datetime_string("2027-01-01T14:03:00") * 1000.0 - bias
	var rate := func(short: float, hours: float) -> float: return short / (hours * 60.0)
	# Regression (fast playtest run 13, pt-techtree): a Manifest that brings the Ambaric Transformer along promised 130, then cost 170.
	check.call(HudScreenManifestData.priced_count({"gold": 10}) == 0 and HudScreenManifestData.priced_count({"gold": 63, "goldBeforeDiscount": 70}) == 2, "Manifest: the price says how many count, gifts left out")
	check.call(HudScreenManifestData.gold_cost(HudScreenManifestData.count_after(["a", "b", "c"], "urban-mintworks")) == 170 and HudScreenManifestData.count_after(["a", "plastics"], "radar") == 3 and HudScreenManifestData.count_after(["a"], "trade") == 2, "Manifest: the next price counts the Ambaric Transformer it brings")
	var text := HudScreenManifestData.coin_short(0.0, 40.0, rate.call(40.0, 40.0), friday)
	check.call(text == "Need 40 more Coin · +24.0/day · about Sun 06:00", "the wait is a clock time: %s" % text)
	var steady := [0.0, 10.0, 50.0, 59.0, 600.0].all(func(minutes: float) -> bool: return HudCoinClock.ready(minutes * rate.call(40.0, 40.0), 40.0, rate.call(40.0, 40.0), friday + minutes * 60000.0) == "about Sun 06:00")
	check.call(steady, "it stays the same as time passes and coin comes in")
	check.call(HudCoinClock.ready(0.0, 10.0, rate.call(10.0, 168.0), friday) == "about Jan 8", "a week off gives the date")
	check.call(HudCoinClock.ready(0.0, 10.0, rate.call(10.0, 0.1), friday) == "about Fri 14:10", "a short wait rounds up")
	check.call(HudCoinClock.ready(0.0, 10.0, 0.0, friday) == "" and HudCoinClock.ready(0.0, 10.0, -1.0, friday) == "" and HudCoinClock.ready(0.0, 10.0, NAN, friday) == "", "no income, no time")


static func _heading(check: Callable) -> void:
	var now := 100.0 * HOUR
	var timeline := {"from": now - 36.0 * HOUR, "to": now}
	var back := {"at": now, "elapsedMs": 75.0 * HOUR}
	check.call(HudScreenChronicleAway.headline_title(timeline, now - 76.0 * HOUR, back) == "You were away 3d 3h", "a long absence is named with what the report covers")
	check.call(HudScreenChronicleAway.headline_title(timeline, now - 76.0 * HOUR, {}) == "Last 36 hours only · last looked 3d 4h ago", "playing on without looking is no absence")
	check.call(HudScreenChronicleAway.headline_title(timeline, 0.0, {}) == "Last 36 hours only", "a first look has no last one")
	check.call(HudScreenChronicleAway.headline_title(timeline, now - 9.0 * HOUR, back) == "Since you last looked", "within a day the old heading stands")


class Plan extends OrdersScoutPlan:
	var legs: Array = []

	func preview(_flight: Dictionary, _now: float) -> Dictionary:
		return {"route": {"legs": legs}}


static func _scout(check: Callable) -> void:
	var plan := Plan.new(null, null)
	plan.stops.assign([30])
	plan.legs = [{"end": 20, "clamped": true}]
	check.call(plan.note({}, 0.0) == "Stop moved · range limit from your nearest AFC", "the first leg's range counts from the nearest AFC")
	check.call(plan.note({"landsAt": 10.0}, 0.0) == "Stop moved · range limit", "a stop added in flight starts from the drone")
	plan.stops.assign([30, 60])
	plan.legs = [{"end": 30, "clamped": false}, {"end": 50, "clamped": true}]
	check.call(plan.note({}, 0.0) == "Stop moved · range limit", "a later leg starts at the stop before it")


static func _labels(node: Node) -> Array:
	return node.find_children("*", "Label", true, false).map(func(label: Label) -> String: return label.text)


## The Ahead tab as the player sees it, and a tap on a charge.
static func run_live(tree: SceneTree, check: Callable) -> void:
	var session := LiveSession.new()
	session._on_message("INIT", {"player": {"id": "me", "gold": 40}, "serverNow": Time.get_unix_time_from_system() * 1000.0})
	tree.root.add_child(session)
	var state := ChargeState.of(session)
	check.call(HudScreenChronicleCharges.rows(state).is_empty(), "no block before charges are dealt")
	state.apply(HOUSE_CHARGES.merged({"charges": [_charge(), _charge({"id": "c2", "title": "Seat of Orn", "held": true, "size": 40}), _charge({"id": "c3", "title": "Set aside", "kept": false})]}))
	var screens := HudScreens.new()
	tree.root.add_child(screens)
	screens.setup(session, null)
	screens.open("Chronicle")
	screens._current._pick_tab("ahead")
	for i in 3:
		await tree.process_frame
	var said := _labels(screens)
	check.call(said.find("YOUR CHARGES") > said.find("WORTH DOING NOW") and said.has("Garrison of Varn") and said.has("12 of 40 land tiles garrisoned"), "Ahead lists a kept charge and its progress")
	check.call(said.has("Held · 40 of 40 land tiles garrisoned") and not said.has("Set aside"), "a completed charge reads Held, one set aside is left out")
	check.call(not said.any(func(text: String) -> bool: return text.contains("Garrison Many")), "no how-to on the Ahead tab")
	var row: Control = screens.find_children("*", "Label", true, false).filter(func(label: Label) -> bool: return label.text == "Garrison of Varn")[0].get_parent().get_parent().get_parent()
	var press := InputEventMouseButton.new()
	press.button_index = MOUSE_BUTTON_LEFT
	row.gui_input.emit(press)
	check.call(screens._name == "Charges", "a tap opens the Charges screen")
	state.apply({"dealtAt": 0, "choiceClosesAt": session.now_ms() + HOUR, "charges": [_charge({"kept": false}), _charge({"id": "c2", "kept": false}), _charge({"id": "c3", "kept": false})]})
	var none: Array = HudScreenChronicleCharges.rows(state)
	check.call(none.size() == 1 and none[0]["title"] == "None kept yet" and String(none[0]["sub"]).begins_with("Keep 2 of 3 · until "), "an open choice with nothing kept says so")
	screens.free()
	session.free()
