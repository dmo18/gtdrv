#!/usr/bin/env bash
# What a release bundle may carry for its ads mode (docs/ADS.md).
#   bash scripts/android-release-ads-check.sh <app-release.aab> <off|sample>
# Run from android/native right after bundleRelease: it also reads the build's
# generated resource values. off: no internet or ad id permission, no ad
# library, no AdMob id anywhere. sample: Google's public sample ids and
# nothing else, the app told it plays test ads.
set -euo pipefail
AAB="$1"; MODE="$2"
SAMPLE='ca-app-pub-3940256099942544'
MAN="$(unzip -p "$AAB" base/manifest/AndroidManifest.xml | strings)"
DEX="$(unzip -l "$AAB" | awk '{print $4}' | grep -E '^base/dex/.*\.dex$' || true)"
has_ad_lib() { for d in $DEX; do if unzip -p "$AAB" "$d" | grep -aq 'com/google/android/libraries/ads/mobile/sdk'; then return 0; fi; done; return 1; }
VALS=app/build/generated/res/resValues/release/values/gradleResValues.xml
fail() { echo "::error::$1"; exit 1; }
case "$MODE" in
  off)
    if grep -q 'android.permission.INTERNET' <<<"$MAN"; then fail 'an ads-off bundle asks for the internet permission'; fi
    if grep -q 'com.google.android.gms.permission.AD_ID' <<<"$MAN"; then fail 'an ads-off bundle asks for the advertising id permission'; fi
    if has_ad_lib; then fail 'an ads-off bundle carries the ad library'; fi
    if [ -f "$VALS" ] && grep -q 'ca-app-pub-' "$VALS"; then fail 'an ads-off bundle carries an AdMob id'; fi
    echo 'ads off: no internet permission, no advertising id permission, no ad library, no AdMob id'
    ;;
  sample)
    grep -q 'android.permission.INTERNET' <<<"$MAN" || fail 'a sample ads bundle lacks the internet permission its ads need'
    grep -q "${SAMPLE}~3347511713" "$VALS" || fail 'a sample ads bundle lacks the sample app id'
    grep -q "${SAMPLE}/5224354917" "$VALS" || fail 'a sample ads bundle lacks the sample unit id'
    grep -q '<string name="ads_mode" translatable="false">test</string>' "$VALS" || fail 'a sample ads bundle is not marked as test ads'
    if grep -o 'ca-app-pub-[0-9]*' "$VALS" | grep -v "^${SAMPLE}$" | grep -q .; then fail 'a sample ads bundle carries an id that is not a sample id'; fi
    echo "ads sample: Google's sample ids only, marked as test ads"
    ;;
  *) fail "unknown ads mode '$MODE'" ;;
esac
