# Shoreline, Avenel and the taxi through the trimmed-surface builder (coupe.py).
# Each car is its own drawing in design_<car>.py (a dict named DESIGN in the
# coupe_designs.py format); this wrapper adds it to the builder's table.
#   CAR=avenel python scripts/blender-kit/curvecar.py --out build/blender-kit/avenel.json [--studio /tmp/a.png]
import importlib, os, runpy, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import coupe_designs
CAR = os.environ['CAR']
coupe_designs.DESIGNS[CAR] = importlib.import_module('design_' + CAR).DESIGN
runpy.run_path(os.path.join(HERE, 'coupe.py'), run_name='__main__')
