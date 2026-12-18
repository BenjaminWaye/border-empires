class_name FlowDates
extends RefCounted
## Dates written the way the player's own country writes them (the web's
## toLocaleDateString), from the system locale.

const MONTH_FIRST := ["US", "PH", "CA", "BZ", "FM", "PW"]
const YEAR_FIRST := ["CN", "JP", "KR", "TW", "HU", "LT", "SE", "MN"]
const DOTTED := ["DE", "AT", "CH", "RU", "PL", "CZ", "SK", "NO", "FI", "DK", "TR", "UA", "RO", "BG", "HR", "SI", "EE", "LV"]


## "2026-12-31" -> "12/31/2026", "31/12/2026", "31.12.2026" or "2026-12-31".
static func local_date(iso: String, locale := "") -> String:
	var parts := iso.left(10).split("-")
	if parts.size() != 3:
		return iso
	var year := int(parts[0])
	var month := int(parts[1])
	var day := int(parts[2])
	var region := (locale if locale != "" else OS.get_locale()).replace("-", "_").get_slice("_", 1).to_upper().left(2)
	if region in MONTH_FIRST:
		return "%d/%d/%d" % [month, day, year]
	if region in YEAR_FIRST:
		return "%04d-%02d-%02d" % [year, month, day]
	if region in DOTTED:
		return "%d.%d.%d" % [day, month, year]
	return "%02d/%02d/%d" % [day, month, year]


## A moment as toLocaleString writes it: "12/31/2026, 3:04:05 PM" in the
## United States, "31/12/2026, 15:04:05" elsewhere, in the player's time zone.
static func local_stamp(unix_ms: float, locale := "") -> String:
	var at := Time.get_datetime_dict_from_unix_time(int(unix_ms / 1000.0) + int(Time.get_time_zone_from_system().get("bias", 0)) * 60)
	var date := local_date("%04d-%02d-%02d" % [at["year"], at["month"], at["day"]], locale)
	var region := (locale if locale != "" else OS.get_locale()).replace("-", "_").get_slice("_", 1).to_upper().left(2)
	if region in MONTH_FIRST:
		return "%s, %d:%02d:%02d %s" % [date, (int(at["hour"]) + 11) % 12 + 1, at["minute"], at["second"], "PM" if int(at["hour"]) >= 12 else "AM"]
	return "%s, %02d:%02d:%02d" % [date, at["hour"], at["minute"], at["second"]]
