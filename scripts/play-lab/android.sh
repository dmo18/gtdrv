#!/usr/bin/env bash
set -euo pipefail

mkdir -p play-lab-results
package=com.ssi18.palmjacked
case "$PHONE_PROFILE" in
  compact) size=720x1600; density=320; ram=2048 ;;
  large) size=1080x2400; density=420; ram=3072 ;;
  *) exit 2 ;;
esac

capture_evidence() {
  timeout 15 adb logcat -d -t 2000 >play-lab-results/logcat.txt || true
  timeout 15 adb exec-out screencap -p >play-lab-results/final.png || true
  timeout 10 adb emu kill || true
}
trap capture_evidence EXIT

echo no | avdmanager create avd --force --name palmjacked-lab \
  --package "system-images;android-${ANDROID_API};google_apis;x86_64" --device pixel_4
emulator -avd palmjacked-lab -no-window -no-audio -no-boot-anim -no-snapshot \
  -accel on -gpu swiftshader_indirect -memory "$ram" -cores 2 >play-lab-results/emulator.txt 2>&1 &
timeout 240 bash -c 'until [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d "\r")" == 1 ]]; do sleep 2; done'
adb shell wm size "$size"
adb shell wm density "$density"
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1
adb shell input keyevent 82
adb install app-debug.apk
# Disable network in the guest after installation to exercise the packaged app.
adb shell svc wifi disable
adb shell svc data disable
adb shell am start -W -n "$package/.MainActivity"
timeout 40 bash -c 'until adb shell cat /proc/net/unix | grep -Fq webview_devtools_remote_; do sleep 1; done'
pid=$(adb shell pidof "$package" | tr -d '\r')
adb forward tcp:9222 "localabstract:webview_devtools_remote_${pid}"
adb shell dumpsys webviewupdate >play-lab-results/webview.txt
node scripts/play-lab/android.mjs
