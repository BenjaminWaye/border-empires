class_name RefineryRulesGrid
extends RefCounted
## Test-only map builder for the refinery rules (refinery-test-fixtures.ts):
## one character per tile.
##   .  owned SETTLED land     f  owned FRONTIER land     _  unowned land
##   ~  sea                    ^  mountain                e  enemy SETTLED land
##   T  owned TOWN-tier town   t  owned SETTLED titanium  r  owned FRONTIER titanium
##   x  unowned titanium       E  enemy SETTLED titanium  g  owned SETTLED gems
##   m  owned SETTLED umbrite

const OWNER := "p1"
const ENEMY := "p2"
const ORIGIN := 10

var tiles := {}
var rules: RefineryRules


func _init(rows: Array) -> void:
	for dy in rows.size():
		var row: String = rows[dy]
		for dx in row.length():
			var ch := row[dx]
			var x := ORIGIN + dx
			var y := ORIGIN + dy
			var tile := {"x": x, "y": y, "terrain": "SEA" if ch == "~" else ("MOUNTAIN" if ch == "^" else "LAND")}
			if ch in [".", "T", "t", "g", "m", "E", "e"]:
				tile["ownershipState"] = "SETTLED"
			if ch in ["f", "r"]:
				tile["ownershipState"] = "FRONTIER"
			if ch in [".", "f", "T", "t", "r", "g", "m"]:
				tile["ownerId"] = OWNER
			if ch in ["e", "E"]:
				tile["ownerId"] = ENEMY
			if ch in ["t", "r", "x", "E"]:
				tile["resource"] = "TITANIUM"
			if ch == "g":
				tile["resource"] = "GEMS"
			if ch == "m":
				tile["resource"] = "UMBRITE"
			if ch == "T":
				tile["town"] = {"populationTier": "TOWN"}
			tiles["%d,%d" % [x, y]] = tile
	rules = RefineryRules.new(func(x: int, y: int) -> Dictionary: return tiles.get("%d,%d" % [x, y], {}))


## Grid coordinates (column, row) to world tile coordinates.
static func at(column: int, row: int) -> Dictionary:
	return {"x": ORIGIN + column, "y": ORIGIN + row}


static func key(column: int, row: int) -> String:
	return "%d,%d" % [ORIGIN + column, ORIGIN + row]


func tile(column: int, row: int) -> Dictionary:
	return tiles[key(column, row)]


func place(column: int, row: int, record: Dictionary) -> Dictionary:
	var t := tile(column, row)
	var made := {"ownerId": OWNER}
	made.merge(record, true)
	t["economicStructure"] = made
	return t


## Every owned SETTLED tile within one tile (Chebyshev) of the town at (column, row) belongs to it.
static func ring_resolver(town_column: int, town_row: int) -> Callable:
	return func(owner: String, x: int, y: int) -> String:
		var town := at(town_column, town_row)
		if owner == OWNER and maxi(absi(x - town["x"]), absi(y - town["y"])) <= 1 and (x != town["x"] or y != town["y"]):
			return "%d,%d" % [town["x"], town["y"]]
		return ""
