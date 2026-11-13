#!/bin/bash
# Wipe staging to a fresh season once, right before Day 1. Writes docs/playtest/runs/wiped.txt.
set -e
cd "$(dirname "$0")/../.."
MARK=docs/playtest/runs/wiped.txt
[ -f "$MARK" ] && { echo "already wiped: $(cat $MARK)"; exit 0; }
T="$(ssh -o BatchMode=yes root@178.105.133.33 "grep '^ADMIN_API_TOKEN=' /etc/border-empires/secrets.env | cut -d= -f2-")"
[ -n "$T" ] || { echo "no token"; exit 1; }
curl -sf -X POST "https://api-staging.borderempires.com/admin/season/start-next?force=true" -H "Authorization: Bearer $T"; echo
sleep 20
W=$(curl -sf https://api-staging.borderempires.com/admin/world -H "Authorization: Bearer $T")
echo "$W" | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d.get("sizeStatus"),d.get("season",{}).get("seasonId"),d.get("aiPlayers"))'
echo "$(date -u +%FT%TZ) $(echo "$W" | python3 -c 'import json,sys;print(json.load(sys.stdin).get("season",{}).get("seasonId"))')" > "$MARK"
