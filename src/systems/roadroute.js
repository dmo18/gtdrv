// On-road GPS guidance: while a GPS route is followed in a car or tank, the
// route ahead is drawn on the street itself as blue dots with an arrow every
// few meters (core/roadroute.js lays them out, render/routearrows.js draws
// them), the same route as the minimap line (systems/objective.js), shown
// exactly while the turn pill guides (objective.guiding), so it
// moves on as the car drives and follows every re-route. Settings, Game,
// "GPS arrows on road" turns it off (progress.settings.roadArrows, on unless
// false). Without a scene (node tests) the layout still runs; nothing is drawn.
import { createRoadRouteLayout, layoutRoadRoute, clearRoadRoute } from '../core/roadroute.js';
import { createRouteArrows } from '../render/routearrows.js';
import { groundFn } from '../world/ground.js';

// The modes that drive on the road (a walker follows the minimap line).
const DRIVE_MODES = { car: true, tank: true };
const WARM_FRAMES = 2;

export function roadArrowsOn(settings) {
  return !settings || settings.roadArrows !== false;
}

export function createRoadRoute(game) {
  const layout = createRoadRouteLayout();
  const view = game.scene ? createRouteArrows(game.scene) : null;
  let groundAt = null, groundCity = null;
  let shown = false, warm = view ? WARM_FRAMES : 0;
  if (view) view.warm();

  const sys = {
    name: 'roadRoute',
    layout,
    view,
    get shown() { return shown; },
    // Whether the marks should be up now.
    wanted() {
      const o = game.objective, p = game.player;
      if (!o || !(o.guiding !== undefined ? o.guiding : o.routing) || !o.tracker || !p || !p.vehicle || DRIVE_MODES[p.mode] !== true) return false;
      return roadArrowsOn(game.progress && game.progress.settings);
    },
    render() {
      if (warm > 0) { warm--; if (warm > 0) return; view.setVisible(false); view.dots.count = view.arrows.count = 0; }
      const on = sys.wanted();
      if (!on) {
        if (shown) { shown = false; clearRoadRoute(layout); if (view) view.setVisible(false); }
        return;
      }
      if (game.city !== groundCity) { groundCity = game.city; groundAt = groundCity ? groundFn(groundCity) : null; }
      const tr = game.objective.tracker;
      const changed = layoutRoadRoute(tr.route, tr.along, tr.seg, layout, groundAt, tr.turn);
      if (view && (changed || !shown)) view.apply(layout);
      if (!shown) { shown = true; if (view) view.setVisible(true); }
    },
  };
  return sys;
}
