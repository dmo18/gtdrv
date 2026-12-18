// Vehicle categories: reference proportion ranges and required features.
// One table drives the quality gates (gates.mjs) for every V6 design. The
// ranges are typical of real vehicles of each class (public dimension data
// for current models, rounded outward); they reject the wrong class or a
// broken build, not a style. Aesthetic quality still needs a person.
//
// Ratios: h_l height / length; wb_l wheelbase / length; ovf_l front
// overhang / length; clear ground clearance (m, lowest body point between
// the arches); wr_h wheel radius / height; gh_h greenhouse (roof top minus
// belt at mid-car) / height; paint share of body area that is paint;
// flat: bluntness, the share of painted area on faces looking straight
// fore or aft (|nx| > 0.97). Boxes and slab fronts score high.
// The game centers the axles (wheelLayout), so a truck's front overhang
// is the mean of a real truck's short front and long rear overhang.
// Bus gh_h is wide because door glass runs nearly to the floor at mid-car.
// requires: features the design must build (see gates.mjs FEATURES).
const R = (lo, hi) => [lo, hi];
export const CATEGORIES = {
  sedan: { h_l: R(0.26, 0.31), wb_l: R(0.55, 0.62), ovf_l: R(0.14, 0.23), clear: R(0.11, 0.21), wr_h: R(0.21, 0.27), gh_h: R(0.27, 0.40), flat: R(0, 0.08), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors2', 'mirrors'] },
  sports: { h_l: R(0.24, 0.29), wb_l: R(0.55, 0.62), ovf_l: R(0.14, 0.23), clear: R(0.09, 0.15), wr_h: R(0.23, 0.30), gh_h: R(0.24, 0.37), flat: R(0, 0.09), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors1', 'mirrors'] },
  muscle: { h_l: R(0.26, 0.31), wb_l: R(0.54, 0.6), ovf_l: R(0.15, 0.23), clear: R(0.11, 0.17), wr_h: R(0.23, 0.29), gh_h: R(0.24, 0.36), flat: R(0, 0.1), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors1', 'mirrors'] },
  compact: { h_l: R(0.28, 0.35), wb_l: R(0.56, 0.64), ovf_l: R(0.13, 0.21), clear: R(0.11, 0.18), wr_h: R(0.2, 0.26), gh_h: R(0.3, 0.42), flat: R(0, 0.1), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors1', 'mirrors'] },
  suv: { h_l: R(0.32, 0.39), wb_l: R(0.55, 0.62), ovf_l: R(0.14, 0.22), clear: R(0.18, 0.27), wr_h: R(0.19, 0.24), gh_h: R(0.3, 0.42), flat: R(0, 0.14), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors2', 'mirrors'] },
  crossover: { h_l: R(0.32, 0.38), wb_l: R(0.56, 0.63), ovf_l: R(0.14, 0.22), clear: R(0.16, 0.23), wr_h: R(0.19, 0.24), gh_h: R(0.3, 0.42), flat: R(0, 0.12), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors2', 'mirrors'] },
  minivan: { h_l: R(0.33, 0.39), wb_l: R(0.56, 0.63), ovf_l: R(0.15, 0.22), clear: R(0.13, 0.2), wr_h: R(0.17, 0.22), gh_h: R(0.36, 0.48), flat: R(0, 0.12), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors2', 'mirrors'] },
  pickup: { h_l: R(0.32, 0.38), wb_l: R(0.55, 0.64), ovf_l: R(0.14, 0.2), clear: R(0.2, 0.32), wr_h: R(0.2, 0.25), gh_h: R(0.27, 0.38), flat: R(0, 0.16), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors1', 'mirrors', 'bed'], bedDepth: R(0.42, 0.62), bed_l: R(0.28, 0.42) },
  crewcab: { h_l: R(0.31, 0.36), wb_l: R(0.58, 0.67), ovf_l: R(0.13, 0.19), clear: R(0.2, 0.32), wr_h: R(0.19, 0.24), gh_h: R(0.27, 0.38), flat: R(0, 0.16), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors2', 'mirrors', 'bed'], bedDepth: R(0.42, 0.62), bed_l: R(0.24, 0.36) },
  van: { h_l: R(0.33, 0.47), wb_l: R(0.53, 0.64), ovf_l: R(0.12, 0.2), clear: R(0.14, 0.23), wr_h: R(0.15, 0.2), gh_h: R(0.2, 0.42), flat: R(0, 0.16), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors2', 'mirrors'] },
  truck: { h_l: R(0.38, 0.5), wb_l: R(0.52, 0.66), ovf_l: R(0.08, 0.21), clear: R(0.22, 0.4), wr_h: R(0.13, 0.18), gh_h: R(0.15, 0.32), flat: R(0.08, 0.3), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors1', 'mirrors', 'box', 'chassis', 'rearBumper', 'markers', 'commercialWheel'], box_l: R(0.5, 0.74) },
  bus: { h_l: R(0.24, 0.36), wb_l: R(0.48, 0.62), ovf_l: R(0.15, 0.25), clear: R(0.2, 0.5), wr_h: R(0.13, 0.17), gh_h: R(0.35, 0.85), flat: R(0.05, 0.3), requires: ['headLamps', 'tailLamps', 'sideGlass', 'doors1', 'mirrors', 'commercialWheel'] },
};
// Spec body types (src/entities/vehicle.js) and the categories they admit:
// a design whose CATEGORY its spec doesn't admit is a misclassified family.
export const SPEC_CATEGORIES = {
  sedan: ['sedan', 'compact', 'muscle'], coupe: ['sports', 'muscle', 'compact'], suv: ['suv', 'crossover'], crossover: ['crossover', 'suv'], pickup: ['pickup', 'crewcab'],
  van: ['van', 'minivan'], truck: ['truck'], bus: ['bus'],
};
