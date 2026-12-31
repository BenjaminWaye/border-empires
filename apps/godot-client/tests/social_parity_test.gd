class_name SocialParityTest
extends RefCounted
## Fealty sides, truce-offer clocks, letters and the "While you were away"
## block against the web client's own cases (client-second-liege.test.ts,
## client-truce-one-clock.test.ts, client-hud-v2-diplomacy-pact.test.ts,
## client-hud-v2-chronicle-away-diplomacy.test.ts).

const HOUR := 3600000.0
const NOW := 1.0e12


static func _demand(id: String, from: String) -> Dictionary:
	return {"id": id, "fromPlayerId": from, "toPlayerId": "me", "fealty": {"liegePlayerId": from}}


static func _name(id: String) -> String:
	return {"ada": "Ada", "bo": "Bo", "cy": "Cy"}.get(id, id)


static func run(check: Callable) -> void:
	_fealty(check)
	_second_liege(check)
	_truce_offers(check)
	_lapsed(check)
	_letters(check)
	_gift_oath(check)
	_seen_first(check)
	_report_opens(check)
	_demand_words(check)
	_plates_aside(check)
	_expand_marks(check)
	_quiet_night(check)
	_charges_step(check)


## client-activity-dashboard-network.test.ts: overnight news opens the Chronicle, but never on a season's first login.
static func _report_opens(check: Callable) -> void:
	for quieted: String in ["season-1", ""]:
		var session := LiveSession.new()
		session.init = {"config": {"season": {"seasonId": "season-1"}}, "player": {"dashboardQuietedSeasonId": quieted}, "activitySeen": {"lastActivitySeenAt": 500}}
		var badge := HudChronicleBadge.new()
		badge.start(session)
		check.call(HudChronicleBadge.briefing_due(), "the report is due until the server answers")
		badge._on_raw("PERSONAL_ACTIVITY_TIMELINE", {"timeline": {"cards": [{"occurredAt": 900}, {"occurredAt": 400}]}})
		check.call(HudChronicleBadge.briefing_due() == (quieted != ""), "cards wait until the Chronicle has opened, and not when it stays shut")
		check.call(badge.opens == (quieted != "") and badge.unread() == 1, "unread news opens the Chronicle, except on a season's first login (%s)" % quieted)
		check.call(badge.take_open() == (quieted != "") and not HudChronicleBadge.briefing_due(), "once open it holds nothing back itself")
		badge._on_raw("PERSONAL_ACTIVITY_TIMELINE", {"timeline": {"cards": [{"occurredAt": 950}]}})
		check.call(not badge.opens, "the Chronicle opens itself once a session")
		session.free()


## client-ai-envoy.test.ts: the demand names what it wants, and the button matches.
static func _plates_aside(check: Callable) -> void:
	var entry := [5, {"name": "Tazyrharbor", "status": "", "population": -1, "growth": ""}, 100.0, 200.0, 1.0, "5,0"]
	check.call(MapLabels.covers_mark(entry, {9: Vector2(110, 190)}), "a plate over a tile the guide marks steps aside")
	check.call(not MapLabels.covers_mark(entry, {9: Vector2(110, 230)}) and not MapLabels.covers_mark(entry, {5: Vector2(100, 190)}), "it stays beside a mark, and over its own town's")
	check.call(MapLabels.covers_mark(entry, {9: MapLabels.result_box(Vector2(130, 220), "Beaten back · -60 MP")}) and not MapLabels.covers_mark(entry, {9: MapLabels.result_box(Vector2(130, 320), "Beaten back · -60 MP")}), "a plate steps aside for the result of a fight beside its town")


	check.call(MapLabels.result_box(Vector2.ZERO, "Attack not sent · launch tile under attack").size.x > MapLabels.result_box(Vector2.ZERO, "Lost").size.x + 60.0, "a longer word on a fight clears more of the map")


## A quiet night away opens the Chronicle and says nobody attacked (client-hud-v2-chronicle-headline.test.ts).
static func _quiet_night(check: Callable) -> void:
	var back := {"at": 100.0 * HOUR, "elapsedMs": 22.0 * HOUR, "goldEarned": 92}
	var timeline := {"from": 76.0 * HOUR, "to": 100.0 * HOUR, "cards": []}
	var since := 77.0 * HOUR
	check.call(HudScreenChronicleAway.quiet_night(timeline, since, back, []) == ["Nobody attacked you."], "a quiet night says nobody attacked")
	check.call(HudScreenChronicleAway.quiet_night(timeline, since, back, ["Lost 3 tiles."]).is_empty() and HudScreenChronicleAway.quiet_night(timeline, 100.0 * HOUR, back, []).is_empty(), "never after a loss, nor twice")
	check.call(HudScreenChronicleAway.quiet_night({"from": 0.0, "to": 24.0 * HOUR, "cards": [{"kind": "COMBAT", "occurredAt": 90.0 * HOUR}]}, since, back, []).is_empty(), "nor after a fight")
	for hours: float in [22.0, 2.0]:
		var session := LiveSession.new()
		session.init = {"config": {"season": {"seasonId": "season-1"}}, "player": {"dashboardQuietedSeasonId": "season-1"}, "activitySeen": {"lastActivitySeenAt": 500}}
		session.welcome_back = {"at": 900.0, "elapsedMs": hours * HOUR, "goldEarned": 92}
		var badge := HudChronicleBadge.new()
		badge.start(session)
		badge._on_raw("PERSONAL_ACTIVITY_TIMELINE", {"timeline": {"cards": []}})
		check.call(badge.opens == (hours > 8.0), "the Chronicle opens after %d quiet hours: %s" % [int(hours), str(hours > 8.0)])
		badge.take_open()
		session.free()


## tutorial-guide-grow-input.test.ts: three tiles out, or two when nothing three tiles out will do.
static func _expand_marks(check: Callable) -> void:
	var session := LiveSession.new()
	session.world = WorldData.new()
	session.world.width = 20
	session.world.height = 20
	session.world.terrain.resize(400)
	session.world.terrain.fill(WorldData.TERRAIN_SEA)
	session.self_id = "me"
	var home := 5 * 20 + 5
	session.tiles[home] = {"ownerId": "me"}
	for n in range(1, 4):
		session.world.terrain[home + n] = WorldData.TERRAIN_LAND
		session.explored[home + n] = true
		session.reach["%d,5" % (5 + n)] = true
	check.call(SocialGuideMarks.tiles(session, "grow-expand") == [home + 3], "the guide marks land three tiles out")
	session.reach.erase("8,5")
	check.call(SocialGuideMarks.tiles(session, "grow-expand") == [home + 2], "with none in reach that far, two tiles out")
	check.call(not SocialGuideMarks.reach_claimed(session), "land in reach is still free")
	session.reach.erase("7,5")
	check.call(SocialGuideMarks.tiles(session, "grow-expand") == [home + 1] and not SocialGuideMarks.reach_claimed(session), "a free rim one tile deep is still land to claim")
	session.reach.erase("6,5")
	session.reach["5,5"] = true
	check.call(SocialGuideMarks.tiles(session, "grow-expand").is_empty() and SocialGuideMarks.reach_claimed(session), "with none left in reach nothing is marked, and the step is done")
	# Regression (fast playtest run 15, pt-grandparent): on a narrow coast with only a dock beside us the step never ended.
	session.world.terrain[home + 2] = WorldData.TERRAIN_SEA
	session.tiles[home + 1] = {"dockId": "d1"}
	check.call(SocialGuideMarks.reach_claimed(session), "a dock out of reach on a narrow coast ends the step too")
	session.reach["6,5"] = true
	check.call(SocialGuideMarks.tiles(session, "grow-expand") == [home + 1], "a free dock in reach is marked")
	session.free()


static func _demand_words(check: Callable) -> void:
	var social := SocialState.new()
	social.session = LiveSession.new()
	social.session.player = {"gold": 100}
	var card := SocialEnvoyCard.new()
	card.state = social
	var offer := card.proposal({"voice": "DEMAND", "houseName": "House Coppergate", "targetPlayerId": "ai-3", "prices": {"alliance": 40, "truce12": 14}})
	check.call(offer["kind"] == "fealty" and offer["label"] == "Support their claim" and offer["send"]["fealtyStanding"] == "SWEAR", "a demand asks for support of its claim")
	var truce := card.proposal({"voice": "TRUCE", "houseName": "House Coppergate", "targetPlayerId": "ai-3", "prices": {"alliance": 40, "truce12": 14}})
	check.call(truce["label"] == "Accept 12h truce" and truce["send"]["durationHours"] == 12, "a truce says how long it lasts (%s)" % truce["label"])
	check.call(SocialEnvoyCard.price_note({"price": 1}, 10.0, 10.0) == "Leaves 9 coin · next Manifest 10 coin" and SocialEnvoyCard.price_note(truce, 100.0, 10.0) == "", "a price that takes the next Manifest out of reach says what is left")
	check.call(not card.with_counter(truce, "ai-3").has("counters"), "terms answer no offer when none is waiting")
	social.session.social = {"truceRequests": [{"id": "t-9", "fromPlayerId": "ai-9"}, {"id": "t-1", "fromPlayerId": "ai-3"}]}
	check.call(card.with_counter(truce, "ai-3").get("counters") == {"kind": "truce", "requestId": "t-1"}, "accepting an envoy's truce replaces that House's waiting offer")
	for line: String in SocialState.data()["envoyLines"]["DEMAND"]:
		check.call(line.contains("Support our claim") and line.contains("gift"), "every demand says what it wants: %s" % line)
	card._opened_ms = Time.get_ticks_msec()
	check.call(not card.settled(), "a tap as the envoy card opens answers nothing")
	card._opened_ms -= SocialEnvoyCard.SETTLE_MS
	check.call(card.settled(), "the envoy card answers taps after its first moment")
	check.call(card.needs_oath_confirm(offer) and not card.settled() and not card.needs_oath_confirm(offer), "an oath asks for a second tap, with its own settling time")
	check.call(not card.needs_oath_confirm(truce), "a truce takes one tap")
	check.call(SocialGuide.farm_plot_why(300, 126.7, "why") == "Needs 300 manpower. You have 126." and SocialGuide.farm_plot_why(300, 300.0, "why") == "why", "the guide names a Farm Plot's price only while it can't be paid")
	card.free()
	social.session.free()
	social.free()


## A House that sees us first (client-ai-envoy.test.ts): asked about once, with no tile.
static func _seen_first(check: Callable) -> void:
	var envoy := SocialEnvoy.new()
	var social := SocialState.new()
	social.session = LiveSession.new()
	social.session.self_id = "me"
	envoy.state = social
	# The server sends it right after INIT, before this node is in the scene: the session keeps it.
	social.session._on_message("HOUSES_SAW_YOU", {"houseIds": ["ai-1", "me", "barbarian-1", "ai-1"], "directions": {"ai-1": "northeast"}})
	check.call(SocialEnvoyCard.direction_text({"targetPlayerId": "ai-1"}, social.session.houses_saw_us) == "Somewhere to the northeast" and SocialEnvoyCard.direction_text({"targetPlayerId": "ai-1", "anchor": {}}, social.session.houses_saw_us) == "", "a House that saw us first says roughly which way it lies")
	envoy._ready()
	check.call(envoy._queue == ["ai-1"] and not envoy.seen_owners.has("ai-1"), "a House that saw us first is asked about once, with no place (%s)" % [envoy._queue])
	envoy._note_seen_by(["ai-2", "ai-3", "ai-4", "ai-5"])
	for id: String in ["ai-1", "ai-2", "ai-3"]:
		check.call(envoy._next_house() == id, "asks about %s" % id)
		envoy._on_raw("AI_ENVOY", {"targetPlayerId": id})
	check.call(envoy._next_house() == "", "at most three cards a session from Houses that saw us first")
	envoy.seen_owners["ai-5"] = 7
	check.call(envoy._next_house() == "ai-5", "a House we see ourselves is still asked about")
	check.call(String(envoy.current().get("targetPlayerId", "")) == "ai-1", "the first envoy is up")
	envoy.answer("LATER")
	check.call(envoy.current().is_empty() and envoy.cards.size() == 2, "after one envoy the next waits")
	envoy._quiet_until = Time.get_ticks_msec()
	check.call(String(envoy.current().get("targetPlayerId", "")) == "ai-2", "and comes once the quiet time is over")
	envoy.answer("LATER")
	envoy._quiet_until = Time.get_ticks_msec()
	envoy._fight_until = social.session.now_ms() - 1000.0
	check.call(envoy.current().is_empty(), "an envoy lets the word on a fight just ended be read first")
	envoy._on_raw("COMBAT_START", {"commandId": MarchTally.STRIKE_PREFIX + "1", "resolvesAt": social.session.now_ms() + 60000.0})
	check.call(envoy.current().is_empty(), "an envoy waits while our own strike is under way")
	envoy._held_since -= SocialEnvoy.FIGHT_HOLD_MS
	check.call(String(envoy.current().get("targetPlayerId", "")) == "ai-3", "but not for ever")
	var log := {"type": "OCCUPATION_SURVEY", "surveyResource": "GEMS", "surveySignature": "REFRACTIVE_GROUND", "surveyX": 3, "surveyY": 4, "bearing": "west", "distanceBand": "NEAR", "confidence": "LOW"}
	social.session.player = {"techIds": ["crystal-lattices"], "eventLog": [log]}
	var clues := HudScreenChronicleFinds.surveys(social.session)
	check.call(clues.size() == 1 and HudScreenChronicleFinds.survey_note(clues[0]).contains("None seen yet"), "a researched clue stays while no deposit is known")
	social.session.tiles[5] = {"resource": "GEMS"}
	social.session.explored[5] = true
	check.call(HudScreenChronicleFinds.surveys(social.session).is_empty(), "and goes once one is")
	var sent := {"targetName": "House Bray", "request": {"id": "t1", "toPlayerId": "ai-2"}}
	social.note_envoy_accepted("truce", "ai-2")
	check.call(SocialNotices.text_for(social, "TRUCE_REQUESTED", sent) == "Truce answer sent to House Bray.", "an envoy's truce we took says our answer went out")
	check.call(SocialNotices.text_for(social, "TRUCE_REQUESTED", sent) == "Truce answer sent to House Bray.", "and so does a second copy of the same request")
	sent["request"]["id"] = "t2"
	check.call(SocialNotices.text_for(social, "TRUCE_REQUESTED", sent) == "Truce offered to House Bray.", "a truce of our own says offered")
	social.note_envoy_accepted("fealty", "ai-2")
	check.call(SocialNotices.text_for(social, "ALLIANCE_REQUESTED", sent) == "Oath sent to House Bray.", "an envoy's oath we took says it went out")
	social.note_envoy_accepted("truce", "ai-2")
	social._envoy_note["at"] -= SocialState.ACCEPT_NOTE_MS
	check.call(SocialNotices.text_for(social, "TRUCE_REQUESTED", sent) == "Truce offered to House Bray.", "an answer that never went out does not name a later offer")
	envoy.free()
	social.session.free()
	if social is Node:
		social.free()


static func _fealty(check: Callable) -> void:
	var social := {"allianceFealty": {"ada": {"liegePlayerId": "ada"}, "bo": {"liegePlayerId": "me"}, "cy": {"liegePlayerId": null}}, "allianceRequests": [_demand("f1", "dov")], "outgoingAllianceRequests": []}
	var allies := ["ada", "bo", "cy"]
	check.call(SocialFealty.recorded(social, allies, "me", "ada") == "SWEAR", "a bond naming them liege reads Your liege, whatever the sizes")
	check.call(SocialFealty.recorded(social, allies, "me", "bo") == "DEMAND", "a bond naming us liege reads Sworn to you")
	check.call(SocialFealty.ally_label(SocialFealty.recorded(social, allies, "me", "cy")) == "Bound by oath", "a bond with no liege on record names no sides")
	check.call(SocialFealty.recorded(social, allies, "me", "dov") == "SWEAR", "a pending demand reads from its own record")
	check.call(SocialFealty.recorded({"allianceFealty": []}, ["ada"], "me", "ada") == "", "an empty record list from an older server is no record")
	check.call(SocialFealty.lieges(social, allies, "me") == ["ada"], "only Houses we are sworn to count as lieges")
	check.call(SocialFealty.starting_side(social, allies, "me", "eve", "SWEAR") == "DEMAND", "sworn elsewhere: a new offer starts on Demand")
	check.call(SocialFealty.starting_side(social, allies, "me", "ada", "DEMAND") == "SWEAR", "a bond keeps its recorded side")
	check.call(SocialFealty.starting_side({}, [], "me", "eve", "SWEAR") == "SWEAR", "sworn to nobody: sizes pick the side")


static func _second_liege(check: Callable) -> void:
	var sworn := {"allianceFealty": {"ada": {"liegePlayerId": "ada"}}, "allianceRequests": [_demand("f1", "bo")]}
	var note := "Already sworn to Ada. Accepting adds another liege."
	var fealty := SocialFealty.new()
	check.call(fealty.second_liege_note(sworn, ["ada"], "me", _demand("f1", "bo"), _name, NOW) == note, "a demand names the liege we already serve")
	check.call(fealty.tap_arms("f1", note, NOW) and fealty.accept_text("f1", NOW) == "Confirm", "the first tap only arms Accept")
	check.call(not fealty.tap_arms("f1", note, NOW + 9000.0), "the second tap accepts")
	fealty.tap_arms("f1", note, NOW)
	check.call(fealty.accept_text("f1", NOW + 10001.0) == "Accept" and fealty.tap_arms("f1", note, NOW + 10001.0), "a late second tap arms again")
	check.call(not SocialFealty.new().tap_arms("f1", "", NOW), "no second liege: one tap accepts")
	var swears := {"id": "f1", "fromPlayerId": "bo", "toPlayerId": "me", "fealty": {"liegePlayerId": "me"}}
	check.call(fealty.second_liege_note(sworn, ["ada"], "me", swears, _name, NOW) == "", "a House swearing to us needs no warning")
	check.call(fealty.second_liege_note({"allianceFealty": {"ada": {"liegePlayerId": "me"}}}, ["ada"], "me", _demand("f1", "bo"), _name, NOW) == "", "being only a liege ourselves needs no warning")
	var two := {"allianceRequests": [_demand("f1", "bo"), _demand("f2", "cy")]}
	var quick := SocialFealty.new()
	quick.accept_sent("f1", NOW)
	check.call(quick.accept_text("f1", NOW) == "Sending…", "a sent accept says so")
	check.call(quick.second_liege_note(two, [], "me", two["allianceRequests"][1], _name, NOW) == "Already swearing to Bo. Accepting adds another liege.", "an unanswered accept counts as a liege")
	check.call(quick.second_liege_note(two, [], "me", two["allianceRequests"][1], _name, NOW + 15001.0) == "", "an accept the server never answered stops counting")


static func _truce_offers(check: Callable) -> void:
	var offer := {"id": "t1", "fromPlayerId": "bo", "toPlayerId": "me", "createdAt": NOW, "expiresAt": NOW + 24 * HOUR, "durationHours": 12}
	var later := NOW + 8 * HOUR + 10 * 60000.0
	var fighting := LiveSession.new()
	fighting.tiles[3] = {"terrain": "LAND", "ownerId": "ai-1"}
	fighting.social = {"truceRequests": [{"id": "t1", "fromPlayerId": "ai-1"}]}
	check.call(SocialTruceOffers.attack_ends(fighting, [3]).ends_with("offers a truce. Attacking ends the offer."), "the attack sheet names the truce offer it would end")
	fighting.social = {"truceRequests": [{"id": "t1", "fromPlayerId": "ai-2"}]}
	check.call(SocialTruceOffers.attack_ends(fighting, [3]) == "", "not another House's offer")
	fighting.social = {"truceRequests": [{"id": "t1", "fromPlayerId": "ai-1", "expiresAt": fighting.now_ms() - 1.0}]}
	check.call(SocialTruceOffers.attack_ends(fighting, [3]) == "", "nor one that ran out")
	fighting.free()
	check.call(SocialTruceOffers.left(offer, later) == "3h 50m", "a 12h offer has 3h 50m left after 8h 10m")
	check.call(SocialTruceOffers.accept_label(offer, later) == "Accept 3h 50m truce", "Accept says the truce we'd get, unrounded")
	check.call(SocialOfferDock.countdown_for({"kind": "truce", "request": offer, "left": SocialTruceOffers.remaining_ms(offer, later)}, later) == "3h 50m", "the dock counts a new truce the same way")
	var extension := offer.merged({"extendsTruce": true}, true)
	check.call(SocialTruceOffers.left(extension, later) == "15h 50m" and SocialTruceOffers.accept_label(extension, later, "Confirm") == "Confirm", "an extension counts down to its answer deadline")
	var card := {"occurredAt": NOW, "counterpartyPlayerId": "bo"}
	check.call(SocialTruceOffers.open_left(card, "me", [offer], later) == " · 3h 50m left", "an open offer's Chronicle row says what is left")
	check.call(SocialTruceOffers.open_left(card, "me", [], later) == "" and SocialTruceOffers.open_left(card, "me", [offer], NOW + 13 * HOUR) == "", "an answered or lapsed offer says nothing more")
	var truce := {"otherPlayerId": "bo", "startedAt": NOW, "endsAt": NOW + 12 * HOUR}
	check.call(SocialTruceOffers.cap_note(truce, NOW) == "Max 48h · 36h more can be added · A new truce can be offered once this ends", "a fresh 12h truce can take 36h more")
	check.call(SocialTruceOffers.cap_note(truce.merged({"endsAt": NOW + 48 * HOUR}, true), NOW).contains("can't be extended"), "a truce at the cap can't be extended")
	check.call(SocialTruceOffers.ended([truce], [], []).size() == 1, "a truce gone from the list has ended")
	check.call(SocialTruceOffers.ended([truce], [], ["bo"]).is_empty() and SocialTruceOffers.ended([truce], [truce], []).is_empty(), "fealty replacing a truce, or a truce still running, is no ending")


static func _lapsed(check: Callable) -> void:
	var named := func(id: String, _fallback: String) -> String: return _name(id)
	var row := func(event: String, id: String, at: float, by := "") -> Dictionary: return {"kind": "DIPLOMACY", "event": event, "counterpartyPlayerId": id, "occurredAt": at, "byPlayerId": by}
	var cards := [row.call("TRUCE_ENDED", "ada", 90.0), row.call("TRUCE_OFFER_EXPIRED", "bo", 80.0, "me"), row.call("TRUCE_OFFER_EXPIRED", "cy", 70.0, "cy"), row.call("TRUCE_BROKEN", "bo", 60.0, "bo"), row.call("TRUCE_BROKEN", "cy", 55.0, "me"), row.call("TRUCE_ENDED", "cy", 10.0), row.call("TRUCE_ENDED", "bo", 200.0)]
	check.call(HudScreenChronicleLapsed.lines(cards, "me", 50.0, 100.0, named) == ["Truce with Ada ended.", "Your truce offer to Bo expired.", "Cy's truce offer expired.", "Bo broke your truce."], "only what lapsed while away is listed, not our own break")
	var replaced := [row.call("ALLIANCE_FORMED", "ada", 91.0), row.call("TRUCE_ENDED", "ada", 90.0)]
	check.call(HudScreenChronicleLapsed.lines(replaced, "me", 50.0, 100.0, named).is_empty(), "a truce that became fealty is no lapse")
	var many: Array = []
	for i in 7:
		many.append(row.call("TRUCE_ENDED", "house%d" % i, 90.0 - i))
	var folded := HudScreenChronicleLapsed.lines(many, "me", 50.0, 100.0, named)
	check.call(folded.size() == 5 and folded[4] == "+3 more below.", "seven lapses fold to four and a count")
	HudScreenChronicleLapsed.reset_for_tests()
	HudScreenChronicleLapsed.beat(1000.0)
	HudScreenChronicleLapsed.beat(30000.0)
	check.call(HudScreenChronicleLapsed.visit_started() == 1000.0, "playing on is one visit")
	HudScreenChronicleLapsed.beat(60000.0, false)
	HudScreenChronicleLapsed.beat(95000.0, true)
	check.call(HudScreenChronicleLapsed.visit_started() == 95000.0, "a minute minimised or stopped starts a new visit")
	check.call(HudScreenChronicleLapsed.sitting_started() == 1000.0, "the goodbye card still counts the same sitting")
	HudScreenChronicleLapsed.reset_for_tests()
	# A device an hour fast must not date the visit before INIT brings the server's clock.
	var early := LiveSession.new()
	SocialState.of(early).mark_visit(true)
	check.call(HudScreenChronicleLapsed.visit_started() == 0.0, "no visit starts before INIT")
	early.free()
	var live := _session()
	SocialState.of(live).mark_visit(true)
	check.call(HudScreenChronicleLapsed.visit_started() > 0.0, "one starts once INIT is in")
	live.free()
	HudScreenChronicleLapsed.reset_for_tests()


static func _letters(check: Callable) -> void:
	check.call(HudScreenMessages.too_long(280) == "" and HudScreenMessages.too_long(292) == "Too long to send: cut 12.", "a letter over 280 says how much to cut")
	check.call(HudScreenMessages.length_of("hi👑") == 4, "letters are counted as the server counts them")


# ---- through the real screens ----

static func _session() -> LiveSession:
	var session := LiveSession.new()
	session._on_message("INIT", {"player": {"id": "me", "allies": ["ada"], "gold": 40}, "serverNow": Time.get_unix_time_from_system() * 1000.0,
		"allianceFealty": {"ada": {"liegePlayerId": "ada"}},
		# Ada is the smaller House: by size she would read as sworn to us.
		"leaderboard": {"overall": [{"id": "me", "name": "Me", "tiles": 90}, {"id": "ada", "name": "Ada", "tiles": 10}, {"id": "bo", "name": "Bo", "tiles": 40}]}})
	return session


static func _buttons(node: Node, text: String) -> Array:
	return node.find_children("*", "Button", true, false).filter(func(button: Button) -> bool: return button.text == text)


static func _says(node: Node, text: String) -> bool:
	return node.find_children("*", "Label", true, false).any(func(label: Label) -> bool: return label.text.contains(text))


## Taps Accept on the offer dock and in the Diplomacy list, and lets a truce end.
static func run_live(tree: SceneTree, check: Callable) -> void:
	var note := "Already sworn to another House. Accepting adds another liege."
	await tree.process_frame  # the runner starts before the root is in the tree
	await _alert_card(tree, check)
	var session := _session()
	tree.root.add_child(session)
	var state := SocialState.of(session)
	check.call(state.ally_label("ada") == "Your liege", "a smaller liege still reads Your liege")
	check.call(state.starting_fealty("bo") == "DEMAND" and state.sworn_elsewhere("bo"), "a deal with another House starts on Demand")
	var demand := _demand("f1", "bo").merged({"fromName": "Bo", "createdAt": session.now_ms(), "expiresAt": session.now_ms() + HOUR})
	session._on_message("ALLIANCE_UPDATE", {"allies": ["ada"], "allianceFealty": {"ada": {"liegePlayerId": "ada"}}, "incomingAllianceRequests": [demand], "outgoingAllianceRequests": []})

	var dock := SocialOfferDock.new()
	tree.root.add_child(dock)
	dock.setup(state, null)
	await tree.process_frame
	check.call(_says(dock, note), "the dock warns before a second liege")
	await _phone_dock(tree, state, check)
	_buttons(dock, "Accept")[0].pressed.emit()
	await tree.process_frame
	check.call(not state.fealty.is_sent("f1", session.now_ms()) and _buttons(dock, "Confirm").size() == 1, "the dock's first tap asks to confirm")
	_buttons(dock, "Confirm")[0].pressed.emit()
	check.call(state.fealty.is_sent("f1", session.now_ms()), "the dock's second tap accepts")
	dock.free()

	state.fealty = SocialFealty.new()
	var screens := HudScreens.new()
	tree.root.add_child(screens)
	screens.setup(session, null)
	screens.open("Diplomacy")
	await _frames(tree)
	check.call(_says(screens, note), "the Diplomacy list warns before a second liege")
	_buttons(screens, "Accept")[0].pressed.emit()
	await _frames(tree)
	check.call(not state.fealty.is_sent("f1", session.now_ms()) and _buttons(screens, "Confirm").size() == 1, "the list's first tap asks to confirm")
	_buttons(screens, "Confirm")[0].pressed.emit()
	await _frames(tree)
	check.call(state.fealty.is_sent("f1", session.now_ms()) and _buttons(screens, "Sending…").size() == 1 and _buttons(screens, "Sending…")[0].disabled, "the list's second tap accepts and shows Sending")
	screens.free()

	var chronicle := HudScreenChronicle.new()
	chronicle.session = session
	var teller := HudScreenChronicleText.new(chronicle)
	var upgraded := {"kind": "TOWN_UPGRADED", "townName": "Aelwatch", "townTier": "CITY", "goldCost": 30, "occurredAt": session.now_ms()}
	check.call(teller.text(upgraded, session.now_ms()) == "Aelwatch upgraded to City · 30 coin" and teller.tone(upgraded) == "gain", "the Chronicle tells a town upgrade")

	var told: Array = []
	session.notice.connect(func(text: String, _kind: String, _tile: int) -> void: told.append(text))
	var truce := {"otherPlayerId": "bo", "otherPlayerName": "Bo", "startedAt": session.now_ms(), "endsAt": session.now_ms() + 12 * HOUR}
	session._on_message("TRUCE_UPDATE", {"activeTruces": [truce]})
	session._on_message("TRUCE_UPDATE", {"activeTruces": []})
	check.call(told == ["Truce with Bo ended."], "a truce that runs out while playing says so once")
	told.clear()
	session._on_message("TRUCE_UPDATE", {"activeTruces": [truce]})
	session._on_message("TRUCE_UPDATE", {"activeTruces": [], "announcement": "Bo broke the truce with Me."})
	check.call(told == ["Bo broke the truce with Me."], "a broken truce keeps its own line")
	told.clear()
	session._on_message("TRUCE_UPDATE", {"activeTruces": [truce]})
	session._on_message("TRUCE_UPDATE", {"activeTruces": [], "announcement": "Pembroke accepted your truce."})
	check.call(told.has("Truce with Bo ended."), "a House named Pembroke is no broken truce")
	_strikes(session, told, check)
	session.free()


## The first long alert must fit its text, not open as a full-height panel.
static func _alert_card(tree: SceneTree, check: Callable) -> void:
	var toast := HudToast.new()
	tree.root.add_child(toast)
	toast.show_text(MarchTally.AFC_REPLACEMENT, "Lost your AFC at (3, 2)", "error")
	toast.place(Vector2(390, 700), true, false, 0.0)
	await _frames(tree)
	check.call(toast.size.x == 366.0 and toast.size.y < 260.0, "a long alert fits its text: %s" % toast.size)
	toast.free()


## A flag's strikes stay off the toast; losing the ground they came from doesn't.
static func _strikes(session: LiveSession, told: Array, check: Callable) -> void:
	told.clear()
	var before := session.chronicle.size()
	var strike := {"commandId": "territory-auto:muster-march:1", "attackerWon": true, "origin": {"x": 1, "y": 1}, "target": {"x": 2, "y": 1}, "changes": []}
	session._on_message("COMBAT_RESULT", strike)
	check.call(told.is_empty() and session.chronicle.size() == before + 1, "a flag's strike goes to the Chronicle without a toast")
	session._on_message("COMBAT_RESULT", strike.merged({"attackerWon": false, "changes": [{"x": 1, "y": 1, "ownerId": "bo"}]}, true))
	check.call(told.size() == 1, "a strike that lost its own ground still toasts")
	check.call(not MarchTally.AFC_REPLACEMENT.contains("free") and MarchTally.AFC_REPLACEMENT.contains("costs 20 coin"), "a lost last AFC says what the replacement costs")


## A new truce's long Accept must not push Decline or "✕" off a phone.
static func _phone_dock(tree: SceneTree, state: SocialState, check: Callable) -> void:
	var now := state.session.now_ms()
	var before: Array = state.session.social.get("truceRequests", [])
	state.session.social["truceRequests"] = [{"id": "t1", "fromPlayerId": "cy", "toPlayerId": "me", "fromName": "Cy", "createdAt": now - 0.2 * HOUR, "expiresAt": now + 24 * HOUR, "durationHours": 24}]
	var phone := SubViewport.new()
	phone.size = Vector2i(360, 700)
	tree.root.add_child(phone)
	var dock := SocialOfferDock.new()
	phone.add_child(dock)
	dock.setup(state, null)
	await _frames(tree)
	check.call(_buttons(dock, "Accept 23h 48m truce").size() == 1 and dock._box.get_global_rect().end.x <= 360.0, "the dock fits a phone")
	phone.free()
	state.session.social["truceRequests"] = before


static func _frames(tree: SceneTree) -> void:
	for i in 4:
		await tree.process_frame


## client-diplomacy-gift-view.test.ts: refusing only as liege doesn't stop gifts winning the AI's own oath.
static func _gift_oath(check: Callable) -> void:
	var ask := {"name": "Milo", "reply": {"found": true, "ai": true, "pricing": {"required": {"truce12": 40, "truce24": 60}, "aiHoldings": {"gold": 30, "towns": [{"x": 4, "y": 4}]}}}, "kind": "truce", "hours": 12, "extension": false, "fealty": "SWEAR",
		"terms": {"give": {"gold": 90}, "ask": {"gold": 0, "towns": [{"x": 4, "y": 4}]}}, "own": {"gold": 100}, "cooldown_ms": 0.0, "agreements": 0, "now": 0.0, "attacking": false}
	check.call(SocialVerdict.judge(ask)["tone"] == "good", "a town asked back can be agreed (%s)" % SocialVerdict.judge(ask))
	ask["attacking"] = true
	check.call(SocialVerdict.judge(ask)["text"] == "Milo would accept, but your attack on the town has to end first.", "not while our attack is on it")
	var reply := {"found": true, "ai": true, "attitude": {"level": "CAUTIOUS", "score": -10}, "gift": {"coinPerPoint": 10.0, "goodwillPoints": 0.0, "maxPoints": 25},
		"allianceRefusal": "Elin is at war with Kara and won't take the oath of a friend of theirs.",
		"pricing": {"required": {"alliance": null, "aiSworn": 196}}}
	var terms := {"give": {"gold": 195}, "ask": {"gold": 0}}
	check.call(String(SocialVerdict.gift("Elin", reply, terms, {"gold": 500})["text"]).contains("Pleased is enough for them to swear fealty to you. "), "a gift can win the oath of an AI that refuses only as liege")
	var short := {"give": {"gold": 100}, "ask": {"gold": 0}}
	check.call(String(SocialVerdict.gift("Elin", reply, short, {"gold": 500})["text"]).contains("About 96 more coin would make them Pleased, enough for them to swear fealty to you. "), "a smaller gift says how much more wins the AI's oath")
	reply["pricing"] = {"required": {"alliance": null, "aiSworn": 1276}}
	check.call(String(SocialVerdict.gift("Elin", reply, terms, {"gold": 500})["text"]).contains("swear fealty to you for 1080 more coin."), "a bigger AI's remaining price is shown")
	reply["pricing"] = {"required": {"alliance": null, "aiSworn": 0}}
	check.call(String(SocialVerdict.gift("Elin", reply, terms, {"gold": 500})["text"]).contains("They would swear fealty to you already, without a gift."), "a gift isn't sold to an AI that would already surrender")
	reply["pricing"] = {"required": {"alliance": null, "aiSworn": null}}
	check.call(String(SocialVerdict.gift("Elin", reply, terms, {"gold": 500})["text"]).contains("Gifts won't win their oath right now"), "a gift can't win an oath refused on both sides")


## tutorial-guide-charges-step.test.ts: the guide's step for picking which sealed charges to keep.
static func _charges_step(check: Callable) -> void:
	var state := SocialState.new()
	state.session = LiveSession.new()
	state.session.self_id = "guide-me"
	var guide := SocialGuide.new()
	guide.state = state
	var charges := ChargeState.of(state.session)
	for step: Array in SocialGuide.STEPS:
		if String(step[0]) == SocialGuide.CHARGES_ID:
			break
		state.hints["guideSteps"] = (state.hints.get("guideSteps", []) as Array) + [step[0]]
	state.hints["guideSeasonId"] = state.season_id()
	check.call(guide.next_step()[0] == "manifest-open" and not guide._observed(SocialGuide.CHARGES_ID), "the charges step is passed over until the deal")
	var deal := func(kept: Array) -> Dictionary:
		return {"dealtAt": 1.0, "choiceClosesAt": 9.0e15, "charges": ["a", "b", "c"].map(func(id: String) -> Dictionary:
			return {"id": id, "title": id, "kind": "SURVEY", "rarity": "COMMON", "kept": id in kept, "held": false, "searchCircle": {"x": 1, "y": 1, "radius": 5}, "targets": []})}
	charges.apply(deal.call(["a", "b"]))
	check.call(guide.view()["title"] == "Open your sealed House charges", "once dealt, the guide asks to open the charges")
	check.call(charges.guide_stage(true) == "choosing", "with the cards open it asks for a pick")
	charges.draft = ["c"]
	check.call(charges.guide_stage(true) == "picking", "a half-made pick no longer offers closing")
	charges.draft = ["a", "c"]
	check.call(charges.guide_stage(true) == "save" and charges.guide_stage(false) == "away", "a new pair asks for Keep, and leaving it unsaved asks to go back")
	charges.apply(deal.call(["a", "c"]))
	check.call(guide._observed(SocialGuide.CHARGES_ID), "the server keeping the new pair ticks the step")
	charges.apply(deal.call(["a", "b"]))
	check.call(charges.guide_stage(true) == "choosing", "the default pair is back")
	charges.focus_id = "a"
	check.call(charges.guide_stage(false) == "away", "Show on map closing the cards is not a decision")
	charges.guide_stage(true)
	check.call(guide._observed(SocialGuide.CHARGES_ID), "opening them again and closing keeps the default pair")
	check.call(guide.next_step()[0] == "manifest-open" and guide.view()["title"] == "Open Manifests", "once settled the guide moves on at once, before the tick is saved")
	guide.free()
	state.session.free()
	state.free()
