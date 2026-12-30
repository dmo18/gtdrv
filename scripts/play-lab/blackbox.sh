#!/usr/bin/env bash
# Black-box checks of the exact phone test APK (no WebView debugging: it
# ships with it off). Only adb is used: install identity, offline cold
# start, staying alive, backgrounding, rotation and Back, and no crash.
# Called by android.sh when BLACKBOX_APK is set; writes play-lab-results/report.json.
set -uo pipefail
apk="${BLACKBOX_APK:?}"
pkg="${BLACKBOX_PACKAGE:?}"
act="$pkg/com.ssi18.palmjacked.MainActivity"
out=play-lab-results
declare -A ok=() detail=()
pass() { ok["$1"]=true; detail["$1"]="$2"; }
fail() { ok["$1"]=false; detail["$1"]="$2"; }
crashes() { adb logcat -d -b crash 2>/dev/null | grep -c "Process: $pkg" || true; }
anrs() { adb logcat -d 2>/dev/null | grep -c "ANR in $pkg" || true; }
alive() { [[ -n "$(adb shell pidof "$pkg" | tr -d '\r')" ]]; }
# The emulator's own apps can hang (seen on API 35 compact, three runs in a
# row: the launcher's "Application Not Responding" box sat over the running
# game and held the focus). That box says nothing about the game, so the app
# it names is stopped and the stop is recorded in the report. A box that
# names the game itself is never touched: it stays a failure (focus and anrs).
dismissed=""
clear_foreign_anr() {
  local n who
  for n in 1 2 3; do
    who=$(adb shell dumpsys window | tr -d '\r' | grep -m1 mCurrentFocus | sed -n 's/.*Application Not Responding: \([A-Za-z0-9_.]*\).*/\1/p')
    [[ -z "$who" || "$who" == "$pkg" ]] && return 0
    adb shell am force-stop "$who"
    dismissed="${dismissed:+$dismissed,}$who"
    sleep 3
  done
}
focused() { clear_foreign_anr; adb shell dumpsys window | grep mCurrentFocus | grep -v "Application Not Responding" | grep -q "$pkg"; }

c='exact phone APK installs with its recorded identity'
adb install "$apk" >/dev/null
info=$(adb shell dumpsys package "$pkg" | tr -d '\r' | grep -m2 -E 'versionCode|versionName' | xargs)
if [[ "$info" == *"versionCode=${BLACKBOX_VERSION_CODE:?}"* && "$info" == *"versionName=${BLACKBOX_VERSION_NAME:?}"* ]]; then pass "$c" "$info"; else fail "$c" "$info"; fi

c='exact phone APK cold-starts offline and stays running'
c0=$(crashes)
a0=$(anrs)
start=$(adb shell am start -W -n "$act" | tr -d '\r' | sed -n 's/^TotalTime: //p')
sleep 90
clear_foreign_anr
adb exec-out screencap -p >"$out/blackbox-title-a.png"
sleep 20
adb exec-out screencap -p >"$out/blackbox-title-b.png"
size=$(stat -c %s "$out/blackbox-title-b.png")
if alive && focused && [[ "$(crashes)" == "$c0" && "$(anrs)" == "$a0" && "$size" -gt 20000 ]]; then pass "$c" "activity TotalTime ${start} ms; screenshot ${size} bytes"
else fail "$c" "alive=$(alive && echo y || echo n) start=${start} size=${size} crashes=$c0->$(crashes) anrs=$a0->$(anrs) focus=$(adb shell dumpsys window | grep -m1 mCurrentFocus | tr -d '\r' | xargs)"; fi

# The game's pid. The emulator's adb link can drop for a moment ("device
# offline"): the read is repeated only while adb itself fails, never because
# the game is absent, so a dead game still reads as no pid.
gamepid() {
  local p n
  for n in 1 2 3 4 5; do
    if p=$(adb shell pidof "$pkg" 2>/dev/null); then break; fi
    [[ "$(adb get-state 2>/dev/null)" == device ]] && break
    sleep 3
  done
  printf '%s' "$p" | tr -d '\r'
}

c='exact phone APK backgrounds and resumes in the same process'
pid0=$(gamepid)
adb shell input keyevent KEYCODE_HOME; sleep 10
adb shell am start -n "$act" >/dev/null; sleep 5
pid1=$(gamepid)
if [[ -n "$pid0" && "$pid0" == "$pid1" ]] && focused; then pass "$c" "pid $pid0"; else fail "$c" "pid $pid0 -> $pid1"; fi

c='exact phone APK keeps landscape when the phone turns to portrait'
adb shell settings put system user_rotation 0; sleep 4
rot=$(adb shell dumpsys window displays | tr -d '\r' | grep -m1 -oE 'mCurrentRotation=[^ ]+|cur=[0-9]+x[0-9]+' | head -1)
adb exec-out screencap -p >"$out/blackbox-portrait.png"
w=$(python3 -c "import struct,sys;d=open('$out/blackbox-portrait.png','rb').read(24);print(struct.unpack('>II',d[16:24])[0]>struct.unpack('>II',d[16:24])[1])")
adb shell settings put system user_rotation 1; sleep 3
if [[ "$w" == True ]] && alive; then pass "$c" "$rot; screenshot is landscape"; else fail "$c" "$rot; landscape=$w"; fi

c='exact phone APK Back key causes no crash and the app reopens'
c0=$(crashes)
a0=$(anrs)
adb shell input keyevent KEYCODE_BACK; sleep 4
where=$(focused && echo 'stayed in the game' || echo 'left the game')
adb shell am start -n "$act" >/dev/null; sleep 15
if [[ "$(crashes)" == "$c0" ]] && alive && focused; then pass "$c" "Back: $where"; else fail "$c" "Back: $where; crashes $(crashes) vs $c0"; fi

python3 - "$out/report.json" <<PY
import json, sys
names = """$(for k in "${!ok[@]}"; do printf '%s\t%s\t%s\n' "$k" "${ok[$k]}" "${detail[$k]}"; done)"""
checks, results, failures = {}, [], []
for line in filter(None, names.split("\n")):
    n, v, d = line.split("\t")
    checks[n] = v == "true"
    results.append({"suite": "phone-apk", "name": n, "result": "pass" if checks[n] else "fail", "data": d})
    if not checks[n]: failures.append(n)
json.dump({"package": "$pkg", "apk": "$apk", "api": "${ANDROID_API}", "profile": "${PHONE_PROFILE}", "suites": ["phone-apk"],
           "checks": checks, "results": results, "failures": failures, "samples": [],
           "dismissedForeignAnr": [x for x in "$dismissed".split(",") if x]}, open(sys.argv[1], "w"), indent=2)
PY
# The job's exit status is the report's verdict (the earlier line-based grep
# never matched the indented JSON, so failing reports exited 0).
[[ ${#ok[@]} -gt 0 ]] && python3 -c 'import json,sys; sys.exit(1 if json.load(open(sys.argv[1]))["failures"] else 0)' "$out/report.json"
