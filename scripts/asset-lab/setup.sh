#!/bin/sh
# Run from the repository root. No system installs or elevation.
set -eu
if [ ! -x node_modules/.bin/playwright ]; then npm ci --no-audit --no-fund; fi
if [ "${1:-}" != "--v3" ] && ! "${BLENDER:-blender}" --version >/dev/null 2>&1; then
  echo "Set BLENDER to a Blender 4.3 executable. https://www.blender.org/download/releases/4-3/" >&2
  exit 1
fi
if ! "${PYTHON:-python3}" -c 'import numpy' 2>/dev/null; then
  "${PYTHON:-python3}" -m venv build/lab-python
  build/lab-python/bin/python -m pip install 'numpy>=1.26,<3'
  echo 'Run export PYTHON="$PWD/build/lab-python/bin/python" in this shell.'
fi
if [ ! -x "${CHROMIUM:-build/tmp/chromium}" ] && ! node --input-type=module -e "import {chromium} from 'playwright'; import {accessSync} from 'node:fs'; accessSync(chromium.executablePath());" 2>/dev/null; then
  node_modules/.bin/playwright install chromium
fi
echo 'Asset Lab dependencies ready.'
