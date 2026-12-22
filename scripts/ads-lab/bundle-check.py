"""Check the packaged manifest and DEX files of the default release AAB."""

import re
import sys
from zipfile import ZipFile


def check_bundle(bundle_path):
    manifest_path = "base/manifest/AndroidManifest.xml"
    publisher_id = re.compile(rb"ca-app-pub-[0-9]{16}")
    manifest_markers = (
        b"com.google.android.gms.ads.APPLICATION_ID",
        b"com.google.android.gms.permission.AD_ID",
        b"android.permission.ACCESS_ADSERVICES",
    )
    dex_markers = (
        b"com/google/android/libraries/ads/mobile/",
        b"com/google/android/ump/",
    )

    with ZipFile(bundle_path) as bundle:
        # The protobuf manifest stores these attribute names and values as UTF-8.
        manifest = bundle.read(manifest_path)
        if not manifest:
            sys.exit(f"{manifest_path}: empty manifest")
        for marker in manifest_markers:
            if marker in manifest:
                sys.exit(f"{manifest_path}: contains {marker.decode()}")
        if publisher_id.search(manifest):
            sys.exit(f"{manifest_path}: contains an ad publisher ID")

        dex_paths = [
            path for path in bundle.namelist()
            if re.fullmatch(r"base/dex/classes[0-9]*\.dex", path)
        ]
        if "base/dex/classes.dex" not in dex_paths:
            sys.exit("Release bundle is missing base/dex/classes.dex")
        for dex_path in dex_paths:
            dex = bundle.read(dex_path)
            for marker in dex_markers:
                if marker in dex:
                    sys.exit(f"{dex_path}: contains {marker.decode()}")
            if publisher_id.search(dex):
                sys.exit(f"{dex_path}: contains an ad publisher ID")


if __name__ == "__main__":
    check_bundle(sys.argv[1])
    print("Release bundle contains no ad permissions, IDs or SDKs")
