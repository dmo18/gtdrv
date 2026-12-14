#!/usr/bin/env bash
set -euo pipefail
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
echo no | avdmanager create avd -n lab -k "system-images;android-$1;google_apis;x86_64" --force
emulator -avd lab -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -accel on -cores 2 -memory 3072 > "$RUNNER_TEMP/boot.log" 2>&1 &
pid=$!
cleanup() {
  if [ "$?" != 0 ]; then
    tail -25 "$RUNNER_TEMP/boot.log"
    timeout 10 adb exec-out screencap -p > failure.png || true
  fi
  kill "$pid" || true
}
trap cleanup EXIT
timeout 240 bash -c 'adb wait-for-device; until adb shell getprop sys.boot_completed | grep -q 1; do sleep 2; done'
adb shell input keyevent 82
adb shell wm size "$2"
adb shell wm density "$3"
adb shell svc wifi disable
adb shell svc data disable
adb install -t android/native/app/build/outputs/apk/debug/app-debug.apk
pkg=com.ssi18.palmjacked
adb shell am start -W -n "$pkg/.MainActivity"
app=$(adb shell pidof -s "$pkg" | tr -d '\r')
adb forward tcp:9222 "localabstract:webview_devtools_remote_$app"
node scripts/play-lab/drive.mjs "$2"
adb shell input keyevent KEYCODE_HOME
sleep 3
adb shell am start -W -n "$pkg/.MainActivity"
node scripts/play-lab/drive.mjs "$2" resume
