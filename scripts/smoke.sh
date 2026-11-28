#!/usr/bin/env bash
# Curl smoke test against a running instance:  bash scripts/smoke.sh [base_url]
set -euo pipefail
B="${1:-http://localhost:3000}"
post() { curl -fsS -X POST "$B$1" -H 'content-type: application/json' -d "$2"; }
field() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)"; }

echo "== main screen"; curl -fsS "$B/" | grep -o '<title>[^<]*' 
echo "== health";      curl -fsS "$B/api/health"; echo

echo "== onboarding (Hinglish)"
R=$(post /api/onboarding '{"text":"main naya hoon, Kanpur mein rehta hoon, weight loss chahiye, shaam ko 7 baje gym jaata hoon, budget 500 rupaye"}')
echo "$R" | field "d['status'], d['draft']"
DRAFT=$(echo "$R" | field "json.dumps(d['draft'])")
echo "== confirm by voice"
R=$(post /api/onboarding "{\"text\":\"haan sahi hai\",\"stage\":\"confirm\",\"draft\":$DRAFT}")
UID_=$(echo "$R" | field "d['user']['id']")
echo "$R" | field "d['status'], [m['profile']['name'] + ' (' + m['kind'] + ', ' + str(m['score']) + ')' for m in d['matches'][:3]]"

say() { echo "> $1"; post /api/command "{\"userId\":\"$UID_\",\"text\":\"$1\"}" | field "d['intent'], d['status'], '|', d['speech']"; }
say "pehle wale se connect karo"
say "bench press 40 kilo 10 reps"
say "squat 3 sets 12 reps 60 kg"
say "aaj 2 roti dal khaya"
say "chaalis kilo bench press das reps"
say "mera streak dikhao"
echo "OK"
