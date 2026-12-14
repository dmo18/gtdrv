#!/usr/bin/env bash
set -euo pipefail
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
export ANDROID_USER_HOME="$HOME/.android"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
api=$1
ulimit -c 0
sudo setfacl -m u:$USER:rw /dev/kvm
emulator -accel-check
echo no | avdmanager create avd -n lab -k "system-images;android-$1;google_apis;x86_64" --force
if ! emulator -list-avds | grep -Fx lab; then
  avdmanager list avd
  exit 1
fi
cfg="$ANDROID_AVD_HOME/lab.avd/config.ini"
sed -i '/^hw.lcd./d' "$cfg"
printf '\nhw.lcd.width=%s\nhw.lcd.height=%s\nhw.lcd.density=%s\n' "${2%x*}" "${2#*x}" "$3" >> "$cfg"
emulator -avd lab -no-window -no-audio -no-boot-anim -no-snapshot -gpu swangle -feature -Vulkan -accel on -cores 4 -memory 3072 > "$RUNNER_TEMP/boot.log" 2>&1 &
pid=$!
cleanup() {
  if [ "$?" != 0 ]; then
    tail -25 "$RUNNER_TEMP/boot.log"
    grep -Ei 'FATAL EXCEPTION|chromium|WebGL|AndroidRuntime|Capacitor/Console' "$RUNNER_TEMP/log-$api.txt" | tail -30 || true
    timeout 10 adb exec-out screencap -p > "failure-$api.png" || rm -f "failure-$api.png"
  fi
  kill "$pid" || true
  wait "$pid" || true
  avdmanager delete avd -n lab || true
}
trap cleanup EXIT
for i in {1..120}; do
  kill -0 "$pid"
  if timeout 4 adb shell getprop sys.boot_completed 2>/dev/null | grep -q 1; then break; fi
  sleep 2
done
adb shell getprop sys.boot_completed | grep -q 1
adb shell input keyevent 82
# Pre-acknowledge the system fullscreen tutorial on this disposable AVD.
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell wm size
adb logcat > "$RUNNER_TEMP/log-$api.txt" 2>&1 &
# An AVD may finish booting before telephony registers. Disable all radios
# via connectivity and verify offline state before running the game.
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
if adb shell service check phone | grep -q ': found'; then
  adb shell svc data disable || echo 'Cellular service not available'
fi
adb shell dumpsys connectivity | grep -i 'Active default network:' || true
[[ "$(adb shell settings get global airplane_mode_on | tr -d '\r')" == 1 ]]
adb install -t android/native/app/build/outputs/apk/debug/app-debug.apk
pkg=com.ssi18.palmjacked
adb shell am start -W -n "$pkg/.MainActivity"
app=$(adb shell pidof -s "$pkg" | tr -d '\r')
adb forward tcp:9222 "localabstract:webview_devtools_remote_$app"
if [[ "${PLAY_LAB_MODE:-setup}" != drive ]]; then
  node scripts/play-lab/drive.mjs "$2" setup
  exit 0
fi
node scripts/play-lab/drive.mjs "$2" drive
adb shell input keyevent KEYCODE_HOME
sleep 3
adb shell am start -W -n "$pkg/.MainActivity"
node scripts/play-lab/drive.mjs "$2" resume
