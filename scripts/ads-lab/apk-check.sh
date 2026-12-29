#!/usr/bin/env bash
# apk-check.sh <default.apk> <test-ads.apk>: the default app carries no ad
# library, ad permission or ad id; the test-ads app carries only Google's sample ids.
set -euo pipefail
aapt2="${ANDROID_HOME:?}/build-tools/36.0.0/aapt2"
fail=0
bad() { echo "FAIL $1"; fail=1; }
# The game's ids are app resources (app/build.gradle resValue); the SDK's own are in the code.
ids() { { "$aapt2" dump resources "$1" | grep -aoE 'ca-app-pub-[0-9]{16}' || true
  for d in $(unzip -Z1 "$1" | grep -E '^classes[0-9]*\.dex$'); do unzip -p "$1" "$d" | grep -aoE 'ca-app-pub-[0-9]{16}' || true; done; } | sort -u; }
lib() { for d in $(unzip -Z1 "$1" | grep -E '^classes[0-9]*\.dex$'); do unzip -p "$1" "$d" | grep -ac 'com/google/android/libraries/ads/mobile' || true; done | awk '{n+=$1} END {print n+0}'; }

if "$aapt2" dump permissions "$1" | grep -E 'AD_ID|ACCESS_ADSERVICES'; then bad 'the default app asks for an ad permission'; fi
[[ -z "$(ids "$1")" ]] || bad 'the default app has an ad id'
[[ "$(lib "$1")" == 0 ]] || bad 'the default app has the ad library'
[[ "$(lib "$2")" != 0 ]] || bad 'the test-ads app has no ad library'
got="$(ids "$2")"
grep -qx 'ca-app-pub-3940256099942544' <<<"$got" || bad 'the test-ads app has no sample id'
while read -r id; do
  # 3940256099942544 is Google's sample publisher; the zeros are a placeholder inside the SDK itself.
  [[ "$id" == ca-app-pub-3940256099942544 || "$id" == ca-app-pub-0000000000000000 || -z "$id" ]] || bad "another publisher id: $id"
done <<<"$got"
echo "default: $(stat -c %s "$1") bytes, test ads: $(stat -c %s "$2") bytes"
echo 'test-ads permissions:'; "$aapt2" dump permissions "$2"
[[ $fail == 0 ]] && echo 'APK check passed'
exit $fail
