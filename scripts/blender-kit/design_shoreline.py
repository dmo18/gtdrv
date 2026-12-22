# SHORELINE: open-top four-seat boulevard convertible (game spec `convertible`).
# Its own drawing in the coupe_designs.py format (see that file's header), built
# with the builder's open-top option ('open'): gh_base is the cabin opening,
# gh_roof / roof_c only place the windshield header, and there is no roof.
# Side sections use six evenly spaced knots with soft = half the spacing, so
# the flank is one smooth barrel, not a folded polyline.
import numpy as np

_T = (0, 0.2, 0.4, 0.6, 0.8, 1)


def _sec(*d):
    return list(zip(_T, d))


def _ns(a, b, t):
    t = np.clip((t - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _sill(x):
    # top of the dark sill: level under the doors, sweeping up behind the rear wheel
    return 0.27 + 0.06 * float(_ns(0.9, -1.0, x)) + 0.10 * float(_ns(-1.80, -2.16, x))


def _wrap_mat(x, y, z, s, r):
    return 'satin' if z < _sill(x) else 'paint'


def _waist(x, z):
    # the door is drawn in a little at mid height and lets go ahead of the rear
    # wheel, so the haunch swells out of the body side
    along = _ns(1.0, 0.2, x) * (1 - _ns(-0.2, -1.2, x))
    return 0.028 * along * np.exp(-((z - 0.60) / 0.2) ** 2)


def _lamp(a, b, inset=0.0):
    # headlamp between the distances a and b from the nose centre: a slim blade
    # that lifts toward the corner
    lo = lambda s: 0.592 + 0.050 * (s - 0.46) / 0.62
    hi = lambda s: 0.630 + 0.058 * (s - 0.46) / 0.62
    return [(a, lo(a) + inset), (b, lo(b) + inset), (b, hi(b) - inset), (a, hi(a) - inset)]


def _tail(a, b, inset=0.0):
    # tail lamp between the distances a and b from the tail centre
    lo = lambda s: 0.875 - 0.02 * (s - 0.30) / 0.8
    hi = lambda s: 0.925 + 0.012 * (s - 0.30) / 0.8
    return [(a, lo(a) + inset), (b, lo(b) + inset), (b, hi(b) - inset), (a, hi(a) - inset)]


DESIGN = {
    'length': 4.95, 'wheelbase': 2.85, 'wheelRadius': 0.35, 'arch': 0.372,
    'open': {'pillar': 2.2, 'frame': 0.02, 'wall': 'card'}, 'well': 0.30,
    'mats': {'card': ('CABIN', (0.62, 0.52, 0.38))},
    'seat': (0.86, 0.76, 0.58),
    'plan': [(2.475, 0), (2.425, 0.41), (2.25, 0.705), (1.95, 0.862), (1.425, 0.898), (0.7, 0.878), (0.0, 0.866), (-0.75, 0.885),
             (-1.425, 0.916), (-1.98, 0.868), (-2.295, 0.715), (-2.445, 0.41), (-2.475, 0)],
    'bottom': [(0, 0.20), (2, 0.19), (4, 0.18), (6, 0.18), (8, 0.19), (10, 0.215), (12, 0.225)],
    'sections': [
        (0, _sec(0.11, 0.035, 0.005, 0.0, 0.025, 0.075)),
        (2, _sec(0.11, 0.035, 0.005, 0.0, 0.02, 0.06)),
        (3, _sec(0.07, 0.02, 0.0, 0.0, 0.012, 0.04)),
        (4, _sec(0.05, 0.012, 0.0, 0.002, 0.014, 0.04)),
        (6, _sec(0.065, 0.028, 0.01, 0.0, 0.004, 0.04)),
        (8, _sec(0.05, 0.012, 0.0, 0.0, 0.016, 0.06)),
        (10, _sec(0.14, 0.055, 0.015, 0.0, 0.008, 0.03)),
        (12, _sec(0.18, 0.075, 0.02, 0.0, 0.01, 0.035)),
    ],
    'hood_c': [(2.49, 0.67), (2.3, 0.755), (2.0, 0.85), (1.6, 0.925), (1.2, 0.97), (0.9, 0.99), (-0.6, 1.0), (-1.5, 1.045), (-1.9, 1.03), (-2.2, 1.012), (-2.38, 1.015), (-2.49, 1.03)],
    'hood_e': [(2.49, 0.67), (2.3, 0.745), (2.0, 0.825), (1.7, 0.875), (1.425, 0.905), (0.9, 0.91), (0.3, 0.905), (-0.4, 0.925), (-0.9, 0.975), (-1.3, 1.025), (-1.6, 1.04),
               (-1.95, 1.02), (-2.2, 1.0), (-2.38, 1.005), (-2.49, 1.02)],
    'hood_w': [(2.49, 0.80), (1.4, 0.80), (0, 0.80), (-1.0, 0.82), (-1.6, 0.86), (-2.49, 0.86)],
    'fender': (0.2, 1.0), 'fillet': 0.09, 'flare': 0.03, 'flareW': 0.19, 'flareR': 1.2, 'soft': 0.1,
    'domes': [(0.6, 2.3, 0.9, 0.20, 0.52, 0.028)],
    # two fairings behind the rear head restraints, fading into the deck
    'dents': [(-1.5, 0.5, 0.35, 0.17, 0.055)],
    'carve': [_waist],
    'hoodStep': 0.065,
    'gh_base': [(0.97, 0), (0.93, 0.41), (0.74, 0.675), (0.2, 0.712), (-0.45, 0.712), (-1.0, 0.655), (-1.42, 0.56), (-1.55, 0.30), (-1.57, 0)],
    'gh_roof': [(0.12, 0), (0.09, 0.38), (-0.03, 0.62), (-0.3, 0.63), (-0.7, 0.63), (-1.0, 0.60), (-1.2, 0.50), (-1.3, 0.25), (-1.32, 0)],
    'roof_mid': (-0.1, -0.9),
    'roof_c': [(0.4, 1.40), (0.0, 1.40), (-1.4, 1.40)], 'crown': 0.02, 'bow': 0.012, 'roofInset': 0.025,
    'windows': [
        {'poly': [(0, 0.06), (1.90, 0.06), (1.93, 0.90), (0, 0.90)], 'r': [0, 0.03, 0.05, 0]},
    ],
    'gh_mat': lambda u, v: 'gloss_black',
    'splits': [('W', 'f', [(0, 0.27), (1.25, 0.27)]), ('W', 's', [(x, _sill(x)) for x in np.linspace(1.9, -2.2, 42)]),
               ('W', 'r', [(0, 0.43), (0.95, 0.43)])],
    'seams': [
        ('W', 's', [(0.70, 0.29), (0.73, 0.55), (0.70, 0.89)]),
        ('W', 's', [(-0.44, 0.30), (-0.47, 0.60), (-0.44, 0.93)]),
        ('H', None, [(2.25, 0.004), (2.21, 0.40), (2.06, 0.60), (1.6, 0.705), (0.95, 0.73)]),
        ('H', None, [(-2.13, 0.004), (-2.13, 0.40), (-2.19, 0.50), (-2.33, 0.515)]),
    ],
    'pockets': [
        {'at': None, 'sf': 'H', 'poly': [(1.62, 0.25), (1.20, 0.30), (1.20, 0.37), (1.58, 0.345)], 'depth': 0.03, 'r': 0.02},
        {'at': 'f', 'poly': _lamp(0.46, 1.08), 'depth': 0.025, 'r': 0.012},
        {'at': 'f', 'poly': [(0, 0.285), (0.66, 0.285), (0.74, 0.34), (0.50, 0.545), (0, 0.545)], 'depth': 0.07, 'r': [0, 0.03, 0.04, 0.04, 0]},
        {'at': 'f', 'poly': [(0.86, 0.29), (1.0, 0.30), (1.01, 0.50), (0.92, 0.48)], 'depth': 0.05, 'r': 0.025},
        {'at': 's', 'poly': [(1.0, 0.565), (0.80, 0.60), (0.80, 0.665), (0.985, 0.665)], 'depth': 0.03, 'r': 0.014},
        {'at': 'r', 'poly': [(0, 0.875), (0.30, 0.875), *_tail(0.30, 1.10)[1:3], (0.30, 0.925), (0, 0.925)], 'depth': 0.022, 'r': [0, 0, 0.012, 0.012, 0, 0], 'mat': 'gloss_black', 'wall': 'gloss_black'},
        {'at': 'r', 'poly': [(0, 0.60), (0.27, 0.60), (0.25, 0.73), (0, 0.73)], 'depth': 0.02, 'r': [0, 0.02, 0.02, 0], 'mat': 'satin', 'wall': 'satin'},
    ],
    'decals': [
        *[{'at': 'f', 'poly': _lamp(a, a + 0.185, 0.008), 'mat': 'head', 'off': -0.014, 'r': 0.005} for a in (0.48, 0.68, 0.88)],
        *[{'at': 'f', 'poly': [(0, z), (w, z), (w, z + 0.012), (0, z + 0.012)], 'mat': 'alu_dark', 'off': -0.035, 'r': 0} for z, w in ((0.33, 0.68), (0.385, 0.64), (0.44, 0.58), (0.495, 0.52))],
        *[{'at': 'r', 'poly': _tail(a, a + 0.24, 0.008), 'mat': 'tail', 'off': -0.014, 'r': 0.006} for a in (0.32, 0.58, 0.84)],
        {'at': 'r', 'poly': [(0, 0.893), (0.29, 0.893), (0.29, 0.907), (0, 0.907)], 'mat': 'alu_dark', 'off': -0.014, 'r': 0},
        {'at': 's', 'poly': [(0.975, 0.60), (0.82, 0.622), (0.82, 0.636), (0.972, 0.618)], 'mat': 'alu_dark', 'off': -0.016, 'r': 0.003},
        {'at': 'r', 'poly': [(0.84, 0.50), (1.04, 0.505), (1.04, 0.527), (0.84, 0.522)], 'mat': 'reflector', 'off': 0.002, 'r': 0.004},
    ],
    'wrap_mat': _wrap_mat, 'glassOpacity': 0.55,
    'mirror': {'x': 0.66, 'z': 1.0, 'tip': 0.96, 'mat': 'gloss_black'},
    'handles': [(-0.28, 0.87)],
    'tips': [(0.52, 0.35, 0.055)], 'tipIn': -0.035,
    'wings': [{'name': 'split', 'mat': 'satin', 'line': [(2.425, 0, 0.185), (2.375, 0.41, 0.185), (2.2, 0.70, 0.185), (1.96, 0.82, 0.185)], 'chord': 0.09, 'th': 0.016}],
    'blocks': [
        {'name': 'shelf', 'mat': 'card', 'lo': (-1.60, -0.54, 0.30), 'hi': (-1.37, 0.54, 0.93), 'bev': 0.03},
        {'name': 'armrest', 'mat': 'dash', 'lo': (-0.80, 0.615, 0.62), 'hi': (0.50, 0.72, 0.71), 'mirror': True, 'bev': 0.025},
        {'name': 'console', 'mat': 'seat', 'lo': (-0.55, -0.085, 0.50), 'hi': (-0.05, 0.085, 0.60), 'bev': 0.03},
        {'name': 'screen', 'mat': 'gloss_black', 'lo': (0.345, -0.17, 0.80), 'hi': (0.375, 0.17, 0.985), 'bev': 0.008},
    ],
    'wheel': {'width': 0.255, 'rim': 0.296, 'track': 0.785, 'spokes': 6, 'dish': 0.04, 'mat': ('TRIM', (0.17, 0.175, 0.185)), 'lip': 'alu',
              'arms': [((-4, -15), 0.055, 0.015, 0.012), ((4, 15), 0.055, 0.015, 0.012)]},
    'cabin': {'x0': -1.5, 'x1': 0.99, 'w': 0.70, 'belt': 0.95, 'dash': 0.60, 'seats': [-0.24, -1.08], 'back': 0.58, 'seatY': 0.34},
}
