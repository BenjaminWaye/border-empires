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
