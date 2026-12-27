class_name HudCoinClock
extends RefCounted
## When the player can pay, as a local clock time (client-hud-v2-coin-clock.ts):
## "about Sun 06:00", or "about Jan 3" when more than about 6 days off.

const HOUR_MS := 3600000.0
const WEEKDAY_MAX_MS := 6.0 * 24.0 * HOUR_MS
const CLOCK_MAX_MS := 90.0 * 24.0 * HOUR_MS
const MONTHS := ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


## "" when affordable, when income is zero, negative or unknown, and past 90
## days. Counts the exact balance: the whole coin shown moves too rarely.
## Rounded to the hour, or up to 10 minutes when under 2 hours off.
static func ready(gold: float, cost: float, net_per_minute: float, now_ms: float) -> String:
	var short := cost - gold
	if not (short > 0.0) or not (net_per_minute > 0.0):
		return ""
	var wait := short / net_per_minute * 60000.0
	if not (wait <= CLOCK_MAX_MS):
		return ""
	var bias := int(Time.get_time_zone_from_system().get("bias", 0)) * 60
	var local := (now_ms + wait) / 1000.0 + bias
	if wait > WEEKDAY_MAX_MS:
		var day := Time.get_datetime_dict_from_unix_time(int(local))
		return "about %s %d" % [MONTHS[int(day["month"]) - 1], int(day["day"])]
	var rounded := ceilf(local / 600.0) * 600.0 if wait < 2.0 * HOUR_MS else floorf((local + 1800.0) / 3600.0) * 3600.0
	var at := Time.get_datetime_dict_from_unix_time(int(rounded))
	return "about %s %02d:%02d" % [ChargeText.WEEKDAYS[int(at["weekday"])], int(at["hour"]), int(at["minute"])]
