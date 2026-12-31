#!/usr/bin/env bash
# Uploads a signed bundle to the Google Play INTERNAL TESTING track, and only there.
# The track name is fixed in this file on purpose: a public release is never made from here.
# Usage: play-upload-internal.sh <bundle.aab> <versionCode> <versionName>
# Needs PLAY_TOKEN, a short-lived access token for the androidpublisher scope
# (the workflow gets it keyless, see docs/PLAY.md Part 5b). No key file is used.
set -euo pipefail
AAB="$1"; CODE="$2"; NAME="$3"
PKG="com.ssi18.palmjacked"
TRACK="internal"
API="https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}"
UP="https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PKG}"
: "${PLAY_TOKEN:?PLAY_TOKEN is not set}"
test -s "$AAB"
case "$CODE" in ''|*[!0-9]*) echo "::error::versionCode must be a whole number"; exit 1 ;; esac
OUT="$(mktemp)"

# call METHOD URL [curl args...]: prints nothing, leaves the body in $OUT, returns 0 on HTTP 2xx.
call() {
  local method="$1" url="$2"; shift 2
  local status
  status="$(curl -sS -o "$OUT" -w '%{http_code}' -X "$method" -H "Authorization: Bearer ${PLAY_TOKEN}" "$@" "$url")"
  case "$status" in 2*) return 0 ;; *) echo "Google Play answered HTTP ${status}:"; cat "$OUT"; echo; return 1 ;; esac
}

# One whole edit: open, upload, put the release on the internal track, commit.
attempt() {
  local release_status="$1" edit got
  call POST "${API}/edits" -H 'Content-Type: application/json' -d '{}' || return 1
  edit="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).id)' "$OUT")"
  call POST "${UP}/edits/${edit}/bundles?uploadType=media" -H 'Content-Type: application/octet-stream' --data-binary "@${AAB}" || return 1
  got="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).versionCode)' "$OUT")"
  if [ "$got" != "$CODE" ]; then echo "::error::Play read versionCode ${got} from the bundle, expected ${CODE}"; return 1; fi
  call PUT "${API}/edits/${edit}/tracks/${TRACK}" -H 'Content-Type: application/json' \
    -d "{\"track\":\"${TRACK}\",\"releases\":[{\"name\":\"${NAME} (${CODE})\",\"versionCodes\":[\"${CODE}\"],\"status\":\"${release_status}\"}]}" || return 1
  call POST "${API}/edits/${edit}:commit" || return 1
}

RESULT="completed"
if ! attempt completed | tee "$OUT.log"; then
  # While the app has never been published, Play accepts only draft releases from the API.
  if grep -qi "draft" "$OUT.log"; then
    echo "Play accepts only a draft release for this app right now. Trying again as a draft."
    RESULT="draft"
    attempt draft
  else
    exit 1
  fi
fi
{
  echo "### Google Play internal testing"
  echo "- uploaded versionCode ${CODE} (${NAME}) to the internal testing track"
  if [ "$RESULT" = draft ]; then
    echo "- saved as a DRAFT release: open Play Console, Internal testing, and press the roll out button to send it to testers"
  else
    echo "- rolled out to internal testers"
  fi
  echo "- no other track was touched"
} >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"
