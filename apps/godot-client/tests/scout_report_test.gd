extends RefCounted
## The scout report card's "+12 Coin" chip (client-scout-drone-hud.test.ts): the Court's survey bounty.


static func run(check: Callable) -> void:
	var scout := OrdersScoutState.new(null, null)
	scout.report = {"explored": 40, "towns": 1, "surveyBounty": {"coin": 12, "towns": 1, "houses": 1}}
	var kinds: Array = scout.chips().map(func(chip: Dictionary) -> String: return "%s:%d:%s" % [chip["kind"], chip["count"], chip["label"]])
	check.call(kinds == ["explored:40:Tiles", "coin:12:Coin", "town:1:Town"], "scout report: shows the coin the Court paid")
	scout.report = {"explored": 40, "towns": 0}
	check.call(scout.chips().size() == 1, "scout report: no coin chip when nothing was paid")
	# Review of #3432: only the web let go of a report the player had read; here it came back after every screen.
	check.call(OrdersScout.read_already({"at": 1000.0}, 6000.0) and not OrdersScout.read_already({"at": 1000.0}, 5000.0) and not OrdersScout.read_already({"at": 1000.0, "viewed": false}, 90000.0), "scout report: one read for five seconds doesn't come back")
	# Fast playtest run 16 (pt-techtree): it lay over the tile sheet's title and its ✕ on a phone.
	check.call(OrdersScout.report_waits(false, true, true) and not OrdersScout.report_waits(false, true, false) and not OrdersScout.report_waits(false, false, true) and OrdersScout.report_waits(true, false, false), "scout report: waits for an open tile sheet on a phone only")
	_cards_wait(check)


class ReportProbe extends OrdersScout:
	func _process(_delta: float) -> void:
		pass


## Regression (fast playtest run 13, pt-explorer): an envoy opened over the flight report in the first seconds of a visit.
static func _cards_wait(check: Callable) -> void:
	var probe := ReportProbe.new()
	check.call(not FullscreenCards.report_on(null) and not FullscreenCards.report_on(probe), "scout report: no card waits without one")
	probe._card_up = true
	check.call(FullscreenCards.report_on(probe), "scout report: full-screen cards wait while it is up")
	probe.free()
	var envoy := SocialEnvoy.new()
	envoy.state = SocialState.new()
	envoy.state.session = LiveSession.new()
	envoy.cards = [{"targetPlayerId": "p2"}]
	envoy.report_up = func() -> bool: return true
	check.call(envoy.current().is_empty(), "scout report: an envoy waits while it is up")
	envoy.report_up = func() -> bool: return false
	check.call(not envoy.current().is_empty(), "scout report: the envoy comes once it is closed")
	envoy.report_up = func() -> bool: return true
	check.call(not envoy.current().is_empty(), "scout report: an envoy on screen stays")
	envoy.state.session.free()
	envoy.state.free()
	envoy.free()
