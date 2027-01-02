#!/usr/bin/env bash
set -euo pipefail

mkdir -p play-lab-results
package=${BLACKBOX_PACKAGE:-com.ssi18.palmjacked}
case "$PHONE_PROFILE" in
  compact) size=720x1600; density=320; ram=2048 ;;
  large) size=1080x2400; density=420; ram=3072 ;;
  *) exit 2 ;;
esac

capture_evidence() {
  timeout 15 adb logcat -d -t 2000 >play-lab-results/logcat.txt || true
  timeout 15 adb exec-out screencap -p >play-lab-results/final.png || true
  # A "not responding" report, with the stacks of the app's threads where Android kept them
  # (run 53230628877, Android 15 compact: the app did not answer a focus change for 5 s and
  # the log alone could not say what its main thread was waiting for). Evidence only.
  timeout 20 adb shell dumpsys activity lastanr >play-lab-results/lastanr.txt || true
  timeout 30 adb shell dumpsys activity lastanr-traces >play-lab-results/lastanr-traces.txt || true
  timeout 10 adb emu kill || true
}
trap capture_evidence EXIT

export ANDROID_USER_HOME="${RUNNER_TEMP:?}/palmjacked-android"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
boot_device() {
  echo no | avdmanager create avd --force --name palmjacked-$1 --path "$ANDROID_AVD_HOME/palmjacked-$1.avd" \
    --package "system-images;android-$1;google_apis;x86_64" --device pixel_4
  test -f "$ANDROID_AVD_HOME/palmjacked-$1.ini"
  "${ANDROID_HOME:?Android SDK path is required}/emulator/emulator" -avd palmjacked-$1 -no-window -no-audio -no-boot-anim -no-snapshot \
    -accel on -gpu host -feature -Vulkan -memory "$ram" -cores 4 >play-lab-results/emulator.txt 2>&1 &
  emulator_pid=$!
  if ! timeout 240 bash -c '
    until [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d "\r")" == 1 ]]; do
      kill -0 "$1" 2>/dev/null || exit 1
      sleep 2
    done
  ' _ "$emulator_pid"; then
    tail -60 play-lab-results/emulator.txt
    exit 1
  fi
}

# Update Android 11's WebView 83 using only Google-signed packages from
# the Android 13 SDK image. Android verifies signatures on installation.
if [[ "$ANDROID_API" == 30 ]]; then
  boot_device 33
  adb root
  adb wait-for-device
  for pkg in com.google.android.trichromelibrary com.google.android.webview; do
    mkdir -p "$pkg"
    while read -r path; do
      adb pull "$path" "$pkg/"
    done < <(adb shell pm path "$pkg" | tr -d '\r' | sed -n 's/^package://p')
  done
  if ! compgen -G 'com.google.android.trichromelibrary/*.apk' >/dev/null; then
    library=$(adb shell 'find /data/app /product /system /system_ext -iname "*trichrome*.apk" 2>/dev/null' | tr -d '\r' | sed -n '1p' || true)
    if [[ -z "$library" ]]; then
      library=$(adb shell 'find /data/app -ipath "*trichromelibrary*/base.apk"' | tr -d '\r' | sed -n '1p' || true)
    fi
    adb pull "$library" com.google.android.trichromelibrary/
  fi
  adb emu kill
  wait "$emulator_pid" || true
fi
boot_device "$ANDROID_API"
# Root adbd before any port forward: the lab writes taps to the kernel touchscreen (sendevent).
adb root || true
# adbd restarts as root: wait until it is back and the system is still fully booted before any setting.
sleep 3
adb wait-for-device
until [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]]; do sleep 2; done
if [[ "$ANDROID_API" == 30 ]]; then
  for pkg in com.google.android.trichromelibrary com.google.android.webview; do
    if compgen -G "$pkg/*.apk" >/dev/null; then
      adb install-multiple -r "$pkg"/*.apk
    fi
  done
fi
adb logcat -c
# ActivityTaskManager:I shows each activity start and configuration change (a relaunch at launch left a second WebView running).
adb logcat chromium:V Capacitor:V ActivityTaskManager:I AndroidRuntime:E '*:W' >play-lab-results/app-log.txt &
adb shell wm size "$size"
adb shell wm density "$density"
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1
adb shell input keyevent 82
adb shell settings put secure immersive_mode_confirmations confirmed
# The software-rendered Android 15 launcher often hits an input ANR in the
# background; its system dialog then takes focus from the game. Hide other
# apps' error dialogs for every path (blackbox.sh fails on the game's own ANR
# or crash from logcat, so nothing of the game's is hidden from the checks).
adb shell settings put global hide_error_dialogs 1
# Disable network in the guest before the app is installed and started: every run is offline.
# svc alone is not always enough (Android 15 large kept a route to 8.8.8.8 in
# run 50052238104): airplane mode too, then confirm the guest cannot reach out.
# (LAB_NETWORK=on keeps it: only the Ads Lab, which plays Google's sample video.)
for attempt in 1 2 3; do
  [[ "${LAB_NETWORK:-off}" == on ]] && break
  adb shell svc wifi disable || true
  adb shell svc data disable || true
  adb shell cmd connectivity airplane-mode enable >/dev/null 2>&1 || adb shell settings put global airplane_mode_on 1 || true
  sleep 3
  if ! adb shell ping -c 1 -W 2 8.8.8.8 >/dev/null 2>&1; then echo "network off (attempt $attempt)"; break; fi
  echo "network still up after attempt $attempt"
done
if [[ -n "${BLACKBOX_APK:-}" ]]; then
  bash scripts/play-lab/blackbox.sh
  exit $?
fi
adb install app-debug.apk
adb shell am start -W -n "$package/.MainActivity"
timeout 40 bash -c 'until adb shell cat /proc/net/unix | grep -Fq webview_devtools_remote_; do sleep 1; done'
adb shell dumpsys webviewupdate >play-lab-results/webview.txt
node "${LAB_SCRIPT:-scripts/play-lab/android.mjs}"
