#!/usr/bin/env bash
# Rebuilds everything on the ground of Miami Beach from the public sources
# (docs/REAL_BUILDINGS.md "The ground"). Needs lidar_grid.py's grids for the trees.
set -euo pipefail
cd "$(dirname "$0")/../.."
T=scripts/real-buildings
python3 $T/ground.py fetch
python3 $T/aerial.py fetch
python3 $T/cover.py fetch
# Streets: from the guessed widths to the measured ones.
node $T/street-edges.mjs --guessed
python3 $T/ground.py streets
node $T/street-edges.mjs
python3 $T/ground.py check
# What covers the ground, then what stands on it.
python3 $T/cover.py build
node $T/open-ground.mjs
python3 $T/cover.py apply
python3 $T/trees.py
python3 $T/furniture.py
node scripts/bakenet.mjs south-beach
