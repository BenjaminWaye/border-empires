class_name TownParityTest
extends RefCounted
## Losses, town tier upgrades and town plots against the web's rules
## (web PRs 3355, 3356 and 3357), on a small all-land world.

const W := 40
const H := 40
const ME := "town-parity-me"
const HOUR := 3600000.0
const TOWN := 10 * W + 10


static func run(check: Callable) -> void:
	_fallen(check)
	_town_return(check)
	_empty_towns(check)
	_empty_costs(check)
	_found_towns(check)
	_biota(check)
	_upgrade_price(check)
	_upgrade_confirm(check)
	_upgrade_result(check)
	_plot_reasons(check)
	_queued_slots(check)
	_queue_order(check)
	_farm_plots(check)
	_food_garden(check)
	_slot_target(check)
	_slot_supplier(check)
	_agenda(check)


static func _at(x: int, y: int) -> int:
	return y * W + x


static func _world() -> WorldData:
	var world := WorldData.new()
	world.width = W
	world.height = H
	for layer: String in ["terrain", "biome", "region", "shade", "hills", "resource"]:
		var bytes := PackedByteArray()
		bytes.resize(W * H)
		if layer == "terrain":
			bytes.fill(WorldData.TERRAIN_LAND)
		world.set(layer, bytes)
	return world


static func _town(tier := "TOWN", name := "Aelwatch") -> Dictionary:
	return {"ownerId": ME, "ownershipState": "SETTLED", "terrain": "LAND", "town": {"name": name, "populationTier": tier, "population": 1200000, "isFed": true, "goldPerMinute": 1.0}}


static func _mine(extra := {}) -> Dictionary:
	return {"ownerId": ME, "ownershipState": "SETTLED", "terrain": "LAND"}.merged(extra, true)


static func _works(type: String, status := "active") -> Dictionary:
	return {"economicStructure": {"ownerId": ME, "type": type, "status": status}}


## Our town at (10, 10) with its eight plots garrisoned and empty.
static func _session(food := 5) -> LiveSession:
	var session := LiveSession.new()
	session.world = _world()
	session.self_id = ME
	session.player = {"gold": 1000, "manpower": 5000, "manpowerCap": 9000, "developmentProcessLimit": 3, "activeDevelopmentProcessCount": 0, "settleManpowerCost": 20,
		"techIds": ["trade", "census-records", "organized-supply"], "resourceSlots": {"supply": {"FOOD": food}, "demand": {"FOOD": 0}}}
	session.tiles[TOWN] = _town()
	session.own_towns[TOWN] = true
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			if dx != 0 or dy != 0:
				session.tiles[_at(10 + dx, 10 + dy)] = _mine()
	return session


static func _row(rows: Array, id: String) -> Dictionary:
	for row: Dictionary in rows:
		if row["id"] == id:
			return row
	return {}


static func _build(x: int, y: int, type: String, tier := "") -> Dictionary:
	var entry := {"x": x, "y": y, "tileKey": "%d,%d" % [x, y], "kind": "BUILD", "structureType": type}
	if tier != "":
		entry["tier"] = tier
	return entry


# ---- 3355: losses ----

static func _fallen(check: Callable) -> void:
	var now := 10.0 * HOUR
	var at := {"spawnTileKey": "12,34"}
	var start := "You've been given a new start at (12, 34)."
	check.call(FlowFallen.fell_message(at.merged({"at": now - 5 * HOUR}), "Brightwater", now) == "Your empire fell to Brightwater 5h ago. " + start, "the notice says when it fell")
	check.call(FlowFallen.fell_message(at.merged({"at": now - 30 * HOUR}), "", now) == "Your empire fell 1d 6h ago. " + start, "days and hours")
	check.call(FlowFallen.fell_message(at.merged({"at": now - 10000}), "", now) == "Your empire fell just now. " + start, "just now")
	check.call(FlowFallen.fell_message(at.merged({"at": now - 1000, "fellAtUnknown": true}), "Brightwater", now) == "Your empire fell to Brightwater. " + start, "no time when the knock-out time is unknown")
	check.call(FlowFallen.cause_text({"fellAt": now - 3 * HOUR}, "Brightwater", now) == "Your empire fell to Brightwater 3h ago.", "the Redeploy card says who and when")
	check.call(FlowFallen.cause_text({"fellAt": now - 3 * HOUR}, "", now) == "Fell 3h ago.", "the Redeploy card says when alone")
	check.call(FlowFallen.cause_text({"fellAt": now, "withdrawn": true}, "Brightwater", now) == "" and FlowFallen.cause_text(null, "", now) == "", "nothing for a withdrawal or an unknown cause")
	check.call(FlowFallen.fell_ago(now + 5 * 60000.0, now) == "" and FlowFallen.fell_ago(null, now) == "", "no time from the future or without one")
	check.call(FlowFallen.known_name("p9", "p9") == "" and FlowFallen.known_name("p9", "Brightwater") == "Brightwater", "a captor without a name is left out")


static func _town_return(check: Callable) -> void:
	check.call(SocialTownRows.disabled_reason("trade", "give", 0) == "Only in a truce, or a gift to an AI", "why a town can't be returned in a trade")
	check.call(SocialTownRows.disabled_reason("gift", "ask", 0) == "Only in a truce deal", "why a town can't be asked back")
	check.call(SocialTownRows.disabled_reason("truce", "ask", 3) == "Up to 3 towns a deal", "why a fourth town can't be picked")
	check.call(SocialTownRows.disabled_reason("gift", "give", 2) == "", "no reason while towns can be picked")


static func _empty_towns(check: Callable) -> void:
	HudScreenTownsEmpty.reset()
	var session := LiveSession.new()
	session.world = _world()
	session.self_id = ME
	session.player = {"manpower": 15, "settleManpowerCost": 20, "gold": 0}
	var world := session.world
	check.call(HudScreenTownsEmpty.step(session, world, 0.0).is_empty() and HudScreenTownsEmpty._cache.is_empty(), "no land loaded yet: nothing said, nothing kept")
	session.tiles[_at(5, 5)] = _mine()
	session.explored[_at(5, 5)] = true
	var explore := HudScreenTownsEmpty.step(session, world, 0.0)
	check.call(explore.get("kind") == "explore" and HudScreenTownsEmpty.words(session, world, explore)[2] == "Explore", "no town known: explore beside our land")
	# A rival's town is never offered; the nearest neutral one is, with its price.
	session.tiles[_at(7, 5)] = {"ownerId": "foe", "ownershipState": "SETTLED", "terrain": "LAND", "town": {"name": "Rival", "populationTier": "TOWN"}}
	session.tiles[_at(5, 8)] = {"terrain": "LAND", "fogged": true, "town": {"name": "Farhold", "populationTier": "SETTLEMENT"}}
	check.call(HudScreenTownsEmpty.step(session, world, 5000.0).get("kind") == "explore", "the answer is kept between scans")
	var take := HudScreenTownsEmpty.step(session, world, 10000.0)
	check.call(take.get("index") == _at(5, 8) and take.get("manpower") == 30, "Expand To the nearest neutral town, priced by the route")
	var words := HudScreenTownsEmpty.words(session, world, take)
	check.call(words[2] == "Take Farhold" and words[3] == "Expand To 30 MP, then Garrison 20 MP · need 35 more MP", "the button says what it takes")
	# Taken meanwhile: scanned again at once.
	session.tiles[_at(5, 8)]["ownerId"] = "foe"
	check.call(HudScreenTownsEmpty.step(session, world, 10001.0).get("kind") == "explore", "a town someone took is dropped at once")
	session.player["landless"] = true
	check.call(HudScreenTownsEmpty.words(session, world, HudScreenTownsEmpty.step(session, world, 10002.0))[0] == "No towns · No land left", "a landless House is told to redeploy")
	HudScreenTownsEmpty.reset()
	session.free()


static func _empty_costs(check: Callable) -> void:
	check.call(HudScreenTownsEmpty.cost_text(25, 20, 0, 4, 40.0, 0.0) == "Expand To 25 MP, then Garrison 20–100 MP · need 5 more MP", "Garrison is a range up to the whole ring")
	check.call(HudScreenTownsEmpty.cost_text(25, 20, 0, 0, 500.0, 0.0) == "Expand To 25 MP, then Garrison 20 MP", "no range and no shortage")


## Ahead lists unclaimed towns we found, also after a restart, when only the server remembers them.
static func _found_towns(check: Callable) -> void:
	var session := LiveSession.new()
	session.self_id = ME
	session.init = {"player": {"rememberedTiles": [
		{"x": 5, "y": 8, "terrain": "LAND", "townType": "MARKET", "townName": "Farhold", "visibilityState": "FOG"},
		{"x": 6, "y": 5, "terrain": "LAND", "townType": "MARKET", "townName": "Rival", "ownerId": "foe", "ownershipState": "SETTLED", "visibilityState": "FOG"},
		{"x": 7, "y": 5, "terrain": "LAND", "townType": "MARKET", "townName": "Stale", "visibilityState": "FOG"},
		{"x": 5, "y": 6, "terrain": "LAND", "waystationJson": "{\"activated\":false}", "visibilityState": "FOG"}]}, "initialState": {"tiles": [_mine({"x": 5, "y": 5}), {"x": 7, "y": 5, "terrain": "LAND", "townType": "MARKET", "townName": "Near"}]}}
	var world := _world()
	var territory := Territory.new()
	territory.setup_live(world, [], ME)
	session.bind(world, territory)
	var found := HudScreenChronicleFound.towns(session)
	check.call(found == {"towns": [{"index": _at(7, 5), "name": "Near", "fogged": false}, {"index": _at(5, 8), "name": "Farhold", "fogged": true}], "more": 0}, "found towns: nearest first, held ones left out, what we see now wins")
	# A town the world has but we never saw is not hinted at.
	world.town_set[_at(9, 9)] = true
	check.call(HudScreenChronicleFound.towns(session) == found, "an undiscovered town is never listed")
	check.call(found["towns"].size() == 2 and HudScreenChronicleFound.line(found["towns"][1]) == "Farhold · last seen unclaimed" and HudScreenChronicleFound.line(found["towns"][0]) == "Near", "a town out of sight says so")
	# Remembered sites are fogged to every screen that asks: the tracker sends nobody to one last seen days ago.
	check.call(session.waystation_tiles.has(_at(5, 6)) and session.tile(_at(5, 6)).get("fogged") == true and not session.tile(_at(7, 5)).has("fogged"), "remembered tiles are marked fogged, tiles in sight are not")
	# The connection dropped: Near left our sight meanwhile, and a drone found Newtown.
	LiveFogMemory.take_login(session, {"player": {"rememberedTiles": [
		{"x": 7, "y": 5, "terrain": "LAND", "townType": "MARKET", "townName": "Older copy", "visibilityState": "FOG"},
		{"x": 5, "y": 2, "terrain": "LAND", "townType": "MARKET", "townName": "Newtown", "visibilityState": "FOG"}]},
		"initialState": {"tiles": [_mine({"x": 5, "y": 5})]}})
	var lines: Array = HudScreenChronicleFound.towns(session)["towns"].map(HudScreenChronicleFound.line)
	check.call(lines == ["Near · last seen unclaimed", "Newtown · last seen unclaimed", "Farhold · last seen unclaimed"], "after a reconnect: what left our sight is fogged, what the server remembers is added")
	check.call(not session.tile(_at(5, 5)).has("fogged"), "land in sight stays in sight")
	session.free()


# ---- 3356: tier upgrades ----

static func _status(key: String, received := 1, needed := 1, local := 0) -> Dictionary:
	return {"tileKey": key, "received": received, "needed": needed, "local": local}


static func _biota(check: Callable) -> void:
	var R := HudScreenTownUpgradeRules
	var city := [_status("1,1")]
	check.call(R.shortfall("1,1", "GREAT_CITY", city, 1, 0) == {"kind": "town", "received": 2, "needed": 3}, "one site can't cover a Great City")
	check.call(R.shortfall("1,1", "GREAT_CITY", city, 2, 0).is_empty(), "two sites can")
	var older := _status("9,9", 3, 3)
	check.call(R.shortfall("1,1", "GREAT_CITY", [older, city[0]], 2, 0) == {"kind": "town", "received": 1, "needed": 3}, "older towns draw first")
	check.call(R.shortfall("1,1", "CITY", [], 0, 0) == {"kind": "town", "received": 0, "needed": 1}, "a Town becoming a City is forecast too")
	check.call(R.shortfall("1,1", "CITY", [], 0, 1).is_empty(), "its own Vivarium covers a City")
	check.call(R.shortfall("1,1", "CITY", [_status("9,9", 2, 3)], 1, 0) == {"kind": "shared", "short_by": 2}, "sites short, but which town is unknown")
	check.call(R.short_warning({"kind": "shared", "short_by": 1}) == "Biota short by 1: a town may go Unruly" and R.short_warning({"kind": "town", "received": 2, "needed": 3}) == "Will be Unruly: needs sedative biota (2 of 3)", "short warnings")


static func _upgrade_price(check: Callable) -> void:
	var session := _session()
	var R := HudScreenTownUpgradeRules
	check.call(R.gold("CITY", false) == 40 and R.gold("CITY", true) == 20, "a Census Hall halves the price")
	# The server charges by the shared constant; the exported tables must hold the same one.
	var config := FileAccess.get_file_as_string(ProjectSettings.globalize_path("res://").path_join("../../packages/shared/src/config.ts"))
	var found := RegEx.create_from_string("CENSUS_HALL_TOWN_TIER_UPGRADE_GOLD_COST_MULT = ([0-9.]+);").search(config)
	check.call(found != null and is_equal_approx(R.hall_mult(), float(found.get_string(1))), "the Census Hall discount is the shared one (else re-run tools/export-build-catalog.mjs)")
	check.call(not R.has_hall(BuildCatalogState.new(session), TOWN), "no Census Hall, no discount")
	session.tiles[_at(11, 10)] = _mine(_works("CENSUS_HALL", "under_construction"))
	check.call(not R.has_hall(BuildCatalogState.new(session), TOWN), "one still being built gives none")
	session.tiles[_at(11, 10)] = _mine(_works("CENSUS_HALL"))
	check.call(R.has_hall(BuildCatalogState.new(session), TOWN), "an active one on the town's plot does")
	# The tile's own Upgrade row quotes that price, and what goes short.
	session.explored[TOWN] = true
	session.tiles[TOWN]["town"]["nextPopulationTierUpgrade"] = {"targetTier": "CITY", "requiredPopulation": 100000, "goldCost": 40, "available": true}
	var actions := TileActions.new()
	actions.setup(session, session.world, Territory.new())
	var grow := _row(actions.list(TOWN), "grow_town")
	check.call(grow.get("detail") == "20 coin + 1 FOOD slot" and grow.get("description") == "Will be Unruly: needs sedative biota (0 of 1)", "the Upgrade row quotes the discount and the biota")
	# A Vivarium two tiles out counts once the Town is a City (its ring grows).
	session.tiles[_at(12, 10)] = _mine(_works("VIVARIUM"))
	var state := BuildCatalogState.new(session)
	check.call(R.vivaria(state, TOWN, "TOWN") == 0 and R.vivaria(state, TOWN, "CITY") == 1, "Vivaria are counted at the next tier's ring")
	session.free()


static func _upgrade_confirm(check: Callable) -> void:
	var session := _session()
	session.tiles[TOWN] = _town("CITY")
	session.player["manpowerBreakdown"] = {"biotaTowns": [_status("10,10")]}
	session.player["resourceSlots"]["bonusSupply"] = {"supply": {"LUXURY_BIOTA": 2}}
	var shown: Array = []
	var sent: Array = []
	var show := func(title: String, subtitle: String, lines: Array, label: String, go: Callable) -> void: shown.append({"title": title, "subtitle": subtitle, "lines": lines, "label": label, "go": go})
	var send := func() -> void: sent.append(true)
	HudScreenTownUpgradeConfirm.ask(session, TOWN, show, send)
	check.call(shown[0]["title"] == "Upgrade Aelwatch to Great City?" and shown[0]["subtitle"] == "At (10, 10)." and shown[0]["label"] == "Upgrade", "the sheet names the upgrade")
	check.call(shown[0]["lines"] == ["80 coin", "Upkeep 6 → 18 coin a day", "1 more FOOD slot, for good"] and sent.is_empty(), "it lists what it takes and sends nothing yet")
	session.tiles[_at(11, 10)] = _mine(_works("CENSUS_HALL"))
	shown[0]["go"].call()
	check.call(sent.is_empty() and shown.size() == 2 and shown[1]["lines"][0] == "40 coin (Census Hall −50%)", "a price that changed is asked again")
	shown[1]["go"].call()
	check.call(sent.size() == 1, "Upgrade sends it")
	session.tiles[TOWN] = _town("GREAT_CITY")
	shown[1]["go"].call()
	check.call(sent.size() == 1 and shown[2]["title"] == "Town changed", "a town that changed sends nothing and says so")
	session.player.erase("resourceSlots")
	session.tiles[TOWN] = _town("CITY")
	session.tiles[TOWN]["town"].erase("population")
	var lines: Array = HudScreenTownUpgradeConfirm.sheet(session, TOWN)["lines"]
	check.call(lines.has("Population not loaded: the server checks it"), "an unknown population is said")
	check.call(String(lines[-1]).begins_with("Will be Unruly as a Great City (1 of 3 sedative biota)"), "the Unruly penalty is listed")
	shown.clear()  # its callables hold it
	session.free()


static func _upgrade_result(check: Callable) -> void:
	var C := HudScreenTownUpgradeConfirm
	check.call(C.result_label("Aelwatch", "METROPOLIS", {"kind": "town", "received": 2, "needed": 6}) == "Aelwatch is now a Monumental City · Unruly: 2 of 6 biota", "the result says Unruly")
	check.call(C.result_label("", "CITY", {"kind": "shared", "short_by": 1}) == "Your town is now a City · biota short by 1", "the result says the sites are short")
	var session := _session()
	session.tiles[TOWN] = _town("CITY")
	C.remember(TOWN, {"kind": "town", "received": 0, "needed": 1}, session.now_ms())
	session.player["resourceSlots"]["bonusSupply"] = {"supply": {"LUXURY_BIOTA": 9}}
	check.call(C.announce(session, TOWN, "CITY") == "Aelwatch is now a City · Unruly: 0 of 1 biota", "the confirmed forecast is used, not a fresh one")
	check.call(C.announce(session, TOWN, "CITY") == "Aelwatch is now a City", "it is used once")
	var now := session.now_ms()
	check.call(C.note(TOWN, now) == "Aelwatch is now a City" and C.note(TOWN, now + C.NOTE_MS + 1000.0) == "", "the Town screen shows the result for a while")
	session.free()


# ---- 3357: town plots ----

static func _plot_reasons(check: Callable) -> void:
	var session := _session()
	var rows := BuildCatalog.rows_for_town(session, TOWN)
	check.call(not _row(rows, "build_farm_plot")["disabled"] and _row(rows, "build_farm_plot")["target"] == _at(9, 9), "a Farm Plot goes on the first open plot")
	for index: int in session.tiles:
		if index != TOWN:
			session.tiles[index]["resource"] = "TITANIUM"
	rows = BuildCatalog.rows_for_town(session, TOWN)
	check.call(_row(rows, "build_farm_plot")["reason"] == "No open plot can take this: all are resource tiles", "why no plot takes a Farm Plot")
	check.call(not _row(rows, "build_manufactory")["disabled"], "a Manufactory can use those plots")
	# A build queued on the first plot, by us or the server: the next one takes it.
	session.player["devQueue"] = [_build(9, 9, "AETHER_CONDENSER")]
	check.call(_row(BuildCatalog.rows_for_town(session, TOWN), "build_manufactory")["target"] == _at(10, 9), "a plot with a queued build is not used twice")
	session.player["devQueue"] = []
	for index: int in session.tiles:
		if index != TOWN:
			session.tiles[index] = _mine(_works("AETHER_CONDENSER"))
	rows = BuildCatalog.rows_for_town(session, TOWN)
	for id: String in ["build_manufactory", "build_vivarium", "build_ancillary_depot"]:
		check.call(_row(rows, id).get("reason", "") == "Plots full. Remove a building first", "%s says to remove a building" % id)
	# Not while a removal is queued or running: a plot is already on its way.
	session.player["devQueue"] = [_build(9, 9, "REMOVE_STRUCTURE")]
	check.call(BuildCatalogTown.open_plot_reason(BuildCatalogState.new(session), TOWN) == BuildCatalogTown.PLOTS_TAKEN, "a queued removal is not asked for again")
	session.player["devQueue"] = []
	session.tiles[_at(9, 9)]["economicStructure"]["status"] = "removing"
	check.call(BuildCatalogTown.open_plot_reason(BuildCatalogState.new(session), TOWN) == BuildCatalogTown.PLOTS_TAKEN, "a running removal is not asked for again")
	# An AFC's footprint holds no plots.
	session.tiles[_at(9, 8)] = _mine({"afc": {"status": "active", "ownerId": ME}})
	session.tiles[_at(9, 9)] = _mine()
	check.call(BuildCatalogTown.plots(BuildCatalogState.new(session), TOWN).all(func(plot: Dictionary) -> bool: return plot["state"] != "open"), "a tile in an AFC's footprint is no plot")
	session.free()


static func _queued_slots(check: Callable) -> void:
	var session := _session(1)
	check.call(not _row(BuildCatalog.rows_for_town(session, TOWN), "build_manufactory")["disabled"], "one free FOOD slot: a Manufactory fits")
	session.player["devQueue"] = [_build(9, 9, "VIVARIUM")]
	for rows: Array in [BuildCatalog.rows_for_town(session, TOWN), BuildCatalog.rows_for_tile(session, _at(11, 11))]:
		check.call(_row(rows, "build_manufactory")["reason"] == "FOOD slot held by a queued build", "the queued Vivarium holds the slot, on the town and on its plot")
	check.call(not _row(BuildCatalog.rows_for_town(session, TOWN), "build_farm_plot")["disabled"], "a Farm Plot needs no slot")
	session.player["resourceSlots"]["supply"]["FOOD"] = 0
	check.call(_row(BuildCatalog.rows_for_town(session, TOWN), "build_manufactory")["reason"] == "Need a free FOOD slot", "with none free to begin with, the plain shortage")
	session.free()


static func _queue_order(check: Callable) -> void:
	var session := _session()
	session.player["resourceSlots"] = {"supply": {"CRYSTAL": 20}, "demand": {}}
	session.tiles[_at(20, 20)] = _mine({"observatory": {"ownerId": ME, "status": "active"}})
	session.observatory_tiles[_at(20, 20)] = true
	check.call(AetherShots.left_text(session, _at(22, 20)) == "3 of 3 shots", "the Aether list counts the tower's shots")
	session.tiles[_at(20, 20)]["observatory"]["shotsUsedAt"] = [session.now_ms() - 1000.0]
	session.player["domainIds"] = ["afc-oracle-2"]
	check.call(AetherShots.left_text(session, _at(22, 20)) == "5 of 6 shots", "a doubling upgrade and a spent shot count")
	session.world.height = 80  # tall enough that 23 tiles away is not nearer round the edge
	check.call(AetherShots.left_text(session, _at(20, 43)) == "", "a tower out of range counts no shots")
	session.domain_catalog = [{"id": "afc-oracle-2", "effects": {"observatoryRangeBonus": 5}}]
	check.call(AetherShots.left_text(session, _at(20, 43)) == "5 of 6 shots", "and counts them once a range bonus reaches")
	session.domain_catalog = []
	session.world.height = _world().height
	session.player["domainIds"] = []
	session.player["devQueue"] = [_build(21, 20, "OBSERVATORY"), _build(22, 20, "OBSERVATORY")]
	check.call(BuildCatalogSlots.pending(BuildCatalogState.new(session))["used"] == {"CRYSTAL": 5}, "queued Aether Towers cost 2 then 3")
	session.tiles[_at(21, 20)] = _mine({"fort": {"ownerId": ME, "status": "active", "variant": "FORT"}})
	session.player["devQueue"] = [_build(21, 20, "FORT", "TITANIUM_BASTION")]
	check.call(BuildCatalogSlots.pending(BuildCatalogState.new(session))["used"] == {"TITANIUM": 1}, "an in-place upgrade counts only the extra slot")
	session.free()


static func _farm_plots(check: Callable) -> void:
	var session := _session()
	session.tiles[_at(9, 9)] = _mine(_works("FARM_PLOT"))
	session.tiles[_at(10, 9)] = _mine(_works("FARM_PLOT"))
	session.tiles[_at(11, 9)] = _mine(_works("FARM_PLOT", "under_construction"))
	check.call(HudScreenTownFarmPlotsBuilt.rows(BuildCatalogState.new(session), TOWN) == [["3 Farm Plots", "FOOD slots +2.5 · 1 building"]], "Farm Plots are listed with their FOOD")
	session.player["manpower"] = 2000
	LiveTileBooks.take(session, _at(11, 9), session.tiles[_at(11, 9)], true)
	var fix := HudScreenTownFoodPlots.fix(session, 3)
	check.call(int(fix.get("count", 0)) == 2 and String(fix.get("label", "")).begins_with("Build 2 Farm Plots · ") and String(fix["label"]).ends_with(" MP"), "the FOOD fix shows its price and leaves out the plot going up (%s)" % fix.get("label", ""))
	check.call(HudScreenTownFoodPlots.fix(session, 1).is_empty(), "a shortage the plot going up covers offers no more plots")
	check.call(String(HudScreenTownFoodPlots.step(session, false, 3).get("title", "")).begins_with("Build 2 Farm Plots"), "the FOOD row leaves out the plot going up")
	var covered := HudScreenTownFoodPlots.step(session, false, 1)
	check.call(covered.get("title", "") == "1 Farm Plot on the way" and not covered.has("run"), "a covered shortage sells no more plots (%s)" % covered)
	for x in [9, 10, 11]:
		session.tiles[_at(x, 9)] = _mine()
	session.tiles[_at(9, 9)] = _mine(_works("HYDROGARDEN_PLOT"))
	check.call(HudScreenTownFarmPlotsBuilt.rows(BuildCatalogState.new(session), TOWN) == [["1 Hydrogarden Plot", "FOOD slots +3"]], "a Hydrogarden Plot gives 3")
	session.tiles[_at(18, 9)] = _mine(_works("HYDROWORKS"))
	check.call(HudScreenTownFarmPlotsBuilt.rows(BuildCatalogState.new(session), TOWN) == [["1 Hydrogarden Plot", "FOOD slots +5"]], "and 5 near a Hydroworks")
	session.tiles[_at(9, 9)]["economicStructure"]["inactiveReason"] = "manual"
	check.call(HudScreenTownFarmPlotsBuilt.rows(BuildCatalogState.new(session), TOWN) == [["1 Hydrogarden Plot", "1 off"]], "one switched off gives none")
	session.free()


## Fast playtest run 10 (pt-oldphone): Farm Plots (+1) were offered while grain they held took a cheaper Hydrogarden (+2).
static func _food_garden(check: Callable) -> void:
	var session := _session()
	session.player["manpower"] = 2000
	var grain := _at(14, 10)
	session.tiles[grain] = _mine({"resource": "FARM"})
	LiveTileBooks.take(session, grain, session.tiles[grain], true)
	check.call(HudScreenTownFoodGarden.new(session, 3).fix().is_empty(), "no Hydrogarden offered before Hyperfeed Seedstock")
	session.player["techIds"] = (session.player.get("techIds", []) as Array) + ["agriculture"]
	var garden := HudScreenTownFoodGarden.new(session, 3)
	check.call(int(garden.fix().get("index", -1)) == grain and String(garden.fix()["label"]).begins_with("Build Hydrogarden · ") and garden.left == 3, "grain you garrison takes a Hydrogarden (%s)" % garden.fix())
	check.call(garden.steps()[0]["title"] == "Build a Hydrogarden" and garden.steps()[0]["index"] == grain, "and the FOOD list says so")
	session.player["manpower"] = 1
	garden = HudScreenTownFoodGarden.new(session, 3)
	check.call(garden.fix().is_empty() and garden.steps()[0]["index"] == -1, "no button and nothing to tap without the manpower")
	session.tiles[grain]["economicStructure"] = {"type": "HYDROGARDEN", "status": "under_construction", "ownerId": ME}
	garden = HudScreenTownFoodGarden.new(session, 3)
	check.call(garden.left == 1 and garden.fix().is_empty() and garden.steps()[0]["title"] == "1 Hydrogarden on the way", "one going up covers 2 FOOD")
	session.free()


static func _slot_target(check: Callable) -> void:
	var session := _session()
	var rows := [{"index": TOWN, "name": "Aelwatch"}]
	var yes := func(_town: int) -> bool: return true
	var no := func(_town: int) -> bool: return false
	check.call(BuildCatalogSlotTarget.find(session, rows, yes) == {"kind": "build", "town": "Aelwatch", "sub": "Aelwatch has an open build plot", "focus": TOWN}, "idle slots point at the town with an open plot")
	check.call(BuildCatalogSlotTarget.find(session, rows, no).is_empty(), "nothing to build there: no target")
	var plot := _at(11, 10)
	session.tiles[plot]["ownershipState"] = "FRONTIER"
	check.call(BuildCatalogSlotTarget.find(session, rows, no).is_empty(), "a plot out of reach is no target")
	session.reach["11,10"] = true
	check.call(BuildCatalogSlotTarget.find(session, rows, no) == {"kind": "garrison", "town": "Aelwatch", "sub": "Garrison a plot by Aelwatch", "focus": plot}, "else at a plot to garrison")
	session.player["pendingSettlements"] = [{"x": 11, "y": 10}]
	check.call(BuildCatalogSlotTarget.find(session, rows, no).is_empty(), "not one already being garrisoned")
	session.free()


static func _agenda(check: Callable) -> void:
	var session := _session()
	var idle := func() -> Array: return HudScreenChronicleAhead.agenda(session, HudScreenTownsData.rows(session)).filter(func(item: Dictionary) -> bool: return item["kind"] == "slots_idle")
	var items: Array = idle.call()
	check.call(items.size() == 1 and items[0].get("focus") == TOWN and not items[0].has("open"), "the Chronicle's idle-slots row goes to the town")
	for index: int in session.tiles:
		if index != TOWN:
			session.tiles[index] = _mine(_works("AETHER_CONDENSER"))
	check.call(idle.call().is_empty(), "and is left out with nowhere to build")
	# Regression (fast playtest run 11): the agenda recommended an upgrade its own card warned against.
	session.tiles[TOWN]["town"]["nextPopulationTierUpgrade"] = {"targetTier": "CITY", "goldCost": 500, "available": true}
	# Regression (run 12, pt-grandparent): the need first showed once the wait for the City was over.
	var note := func(population: float) -> String: return HudScreenTownUpgradeRules.growth_note(BuildCatalogState.new(session), TOWN, population, 100000.0, "City")
	check.call(note.call(20000.0) == "City needs sedative biota: 0 of 1" and note.call(100000.0) == "", "a growing town says what its next tier will be short of (%s)" % note.call(20000.0))
	# Regression (run 15, pt-grandparent): the line did nothing when tapped, and "these" named no land.
	var fold := VBoxContainer.new()
	var acts: Array[Control] = [Control.new()]
	HudScreenTownLeft._fold(fold, "need", "what", acts)
	var tap := InputEventMouseButton.new()
	tap.button_index = MOUSE_BUTTON_LEFT
	(fold.get_child(0) as Control).gui_input.emit(tap)
	check.call((fold.get_child(1) as Control).visible and acts[0].visible, "tapping the biota need says what biota is and offers the first step")
	fold.free()
	check.call(HudScreenTownBar.short_label("FISH") == "Garrison fish tiles automatically" and HudScreenTownBar.short_label("towns") == "Garrison towns and docks automatically", "the town bar names the land it garrisons")
	var upgrade := func() -> Dictionary: return HudScreenChronicleAhead.agenda(session, HudScreenTownsData.rows(session)).filter(func(item: Dictionary) -> bool: return String(item["kind"]).begins_with("town_upgrade"))[0]
	check.call(upgrade.call()["kind"] == "town_upgrade_saving" and upgrade.call()["sub"] == "Will be Unruly: needs sedative biota (0 of 1)", "an upgrade that would turn the town Unruly is not worth doing now (%s)" % upgrade.call())
	session.player["resourceSlots"]["bonusSupply"] = {"supply": {"LUXURY_BIOTA": 1}}
	check.call(upgrade.call()["kind"] == "town_upgrade" and upgrade.call()["sub"] == "500 Coin · you have 1,000", "and says nothing of it once supplied")
	session.tiles[_at(25, 25)] = _town("TOWN", "Bray")
	session.tiles[_at(25, 25)]["town"]["nextPopulationTierUpgrade"] = {"targetTier": "CITY", "goldCost": 500, "available": true}
	session.own_towns[_at(25, 25)] = true
	session.player["resourceSlots"].erase("bonusSupply")
	check.call(String(upgrade.call()["title"]).ends_with(" once they have biota"), "nor is it lost when several can upgrade (%s)" % upgrade.call())
	# Regression (run 13, pt-techtree): the captured town's card left out what Founding Concession saves.
	var domains: Variant = session.player.get("domainIds")
	session.player["domainIds"] = []
	var full := TownCaptureWatch.core_discount(session)
	session.player["domainIds"] = ["afc-exchequer-1"]
	check.call(full == 0 and TownCaptureWatch.core_discount(session) == 2, "Founding Concession saves a new town 2 FOOD slots")
	session.player["domainIds"] = domains if domains != null else []
	# Regression (run 12, pt-oldphone): "Research Census Office" opened a locked page needing two more Manifests.
	session.tech_catalog = [{"id": "c", "name": "Census", "tier": 3, "prereqIds": ["b"]}, {"id": "b", "name": "Corps", "tier": 2, "prereqIds": ["a"]}, {"id": "a", "name": "Reserve", "tier": 1}]
	check.call(HudScreenTownExtras.first_open_tech(session, "c") == {"tech": "a", "name": "Reserve", "of": 3}, "the first Manifest on the way to a locked one")
	# Regression (same run, pt-explorer): "Need 10000 manpower" for a town just across a channel.
	session.player["manpowerCap"] = 1410
	var route := PackedInt32Array([_at(1, 1), _at(2, 1), _at(3, 1)])
	check.call(TileActionCosts.route_short(session, route, 10000) == "3 tiles by land · needs 10,000 manpower", "a route dearer than the pool says how long it is")
	check.call(TileActionCosts.route_short(session, PackedInt32Array([_at(1, 1), _at(9, 1)]), 2000) == "2 tiles · needs 2,000 manpower" and TileActionCosts.route_short(session, route, 2000, true) == "3 tiles · needs 2,000 manpower" and TileActionCosts.route_short(session, route, 400) == "Need 400 manpower", "by sea it isn't called land, and one a refill covers keeps the need")
	session.free()


## client-hud-v2-slot-supplier-pointer.test.ts: fast playtest run 9, pt-techtree.
static func _slot_supplier(check: Callable) -> void:
	var session := _session()
	var tower := {"id": "build_observatory", "disabled": true, "reason": "Need a free CRYSTAL slot"}
	var link := func(row: Dictionary) -> Dictionary: return HudScreenTownPointers.new(session, TOWN).slot_supplier(row)
	check.call(link.call(tower).is_empty(), "no link to a Condenser that isn't researched")
	# Regression (run 12, pt-predator): "Need a free UMBRITE slot" said nothing of where a slot comes from.
	var catalog := session.tech_catalog
	var goal := String(BuildCatalogState.action("build_aether_condenser").get("tech", ""))
	session.tech_catalog = [{"id": goal, "name": "Lattices", "tier": 2, "prereqIds": ["a"]}, {"id": "a", "name": "Reserve", "tier": 1}]
	check.call(HudScreenTownPointers.new(session, TOWN).slot_manifest(tower) == {"text": "Aether Condenser: Reserve (1 of 2)", "tech": "a"}, "but one to the Manifest that leads to it")
	session.tech_catalog = catalog
	session.player["techIds"].append("crystal-lattices")
	session.player["manpower"] = 0
	check.call(link.call(tower) == {"text": "Build Aether Condenser in Aelwatch", "town": TOWN, "action": "build_aether_condenser"}, "a build short of Crystal names the Condenser (%s)" % link.call(tower))
	check.call(link.call(tower.merged({"reason": "Need a free FOOD slot"}, true)).is_empty(), "a FOOD slot keeps the Farm Plot's link")
	session.tiles[_at(11, 10)] = _mine(_works("AETHER_CONDENSER"))
	check.call(not link.call(tower).is_empty(), "Condensers stack: one standing keeps the link")
	session.tiles[_at(11, 10)] = _mine(_works("AETHER_CONDENSER", "under_construction"))
	check.call(link.call(tower).is_empty(), "one on its way does not")
	session.free()


## A link's building sits far down the list: its row is scrolled to.
static func run_live(tree: SceneTree, check: Callable) -> void:
	var session := _session()
	session.player["techIds"].append("crystal-lattices")
	tree.root.add_child(session)
	var screens := HudScreens.new()
	tree.root.add_child(screens)
	screens.setup(session, null)
	HudScreenTown.pending_pick = "build_aether_condenser"
	HudScreenTown.show_town(screens, TOWN)
	for i in 5:
		await tree.process_frame
	var row := screens.find_child(HudScreenTownBuild.PICKED_ROW, true, false) as Control
	var list: Node = row
	while list != null and not list is ScrollContainer:
		list = list.get_parent()
	check.call(row != null and list != null and (list as ScrollContainer).scroll_vertical > 0 and row.global_position.y < (list as Control).get_global_rect().end.y, "a link's picked building is in view")
	screens.free()
	session.free()
