// Registers the offline service worker. Only for production builds served
// over http(s), never inside the Android wrapper (it already bundles the
// files), and never during the automated browser checks unless asked
// with ?pwa. Safe to import in node: it touches nothing at import time.

export function shouldRegister(env) {
  const { prod, nav, loc, cap } = env;
  // Android's embedded browser ("; wv)") is the app wrapper: files are bundled there.
  if (/; wv\)/.test((nav && nav.userAgent) || '')) return false;
  if (!prod || !nav || !('serviceWorker' in nav)) return false;
  if (cap) return false;
  if (loc.protocol !== 'https:' && loc.hostname !== 'localhost' && loc.hostname !== '127.0.0.1') return false;
  const q = new URLSearchParams(loc.search);
  if (q.has('pwa')) return true;
  return !nav.webdriver && !q.has('autostart');
}

// A new version is looked for the moment the page starts, and taken before
// the game shows anything: the page waits on beforeShow() while the loading
// bar is up. (Until 0.58.78 it was applied while the title showed: after
// every publish the old game built its title scene, the picture went blank
// and everything was built a second time.) A version that turns up after
// beforeShow() has answered waits for the next launch, where it is found
// already waiting and taken at once. Nothing is ever reloaded once the
// title or the game is on screen.
//
//   swc:     navigator.serviceWorker (or a stand-in with the same calls)
//   reload:  () => location.reload()
//   opts:    { findMs, installMs, switchMs, setTimeout } (the waits, for tests)
// Returns { beforeShow(onWait) }: a promise that settles when the game may be
// shown. onWait() is called once if a new version is being fetched meanwhile.
export function watchForUpdate(swc, reload, opts = {}) {
  const findMs = opts.findMs ?? 2500; // the look itself: one small request
  const installMs = opts.installMs ?? 30000; // fetching the new files
  const switchMs = opts.switchMs ?? 4000; // the hand-over after "skip-waiting"
  const later = opts.setTimeout || setTimeout;
  // looking: no answer yet. none: nothing newer (or no way to tell).
  // fetching: a new version is installing. switching: asked to take over.
  let state = 'looking', shown = false, reloaded = false;
  const waiters = [];
  const set = (s) => {
    state = s;
    for (const w of waiters.splice(0)) w();
  };
  const apply = (worker) => {
    if (shown || state === 'switching') return;
    set('switching');
    swc.addEventListener('controllerchange', () => {
      if (reloaded || shown) return;
      reloaded = true;
      reload();
    });
    worker.postMessage('skip-waiting');
  };
  const track = (w) => {
    if (!w) return;
    if (state === 'looking' || state === 'none') set('fetching');
    w.addEventListener('statechange', () => {
      if (w.state === 'installed') apply(w);
      else if (w.state === 'redundant' && state === 'fetching') set('none');
    });
  };
  Promise.resolve()
    .then(() => swc.register('sw.js', { scope: './' }))
    .then((reg) => {
      // The very first visit: nothing is in charge of the page yet, so
      // there is no older version to replace.
      if (!swc.controller) return set('none');
      if (reg.waiting) return apply(reg.waiting);
      reg.addEventListener('updatefound', () => track(reg.installing));
      if (reg.installing) track(reg.installing);
      return Promise.resolve(reg.update()).then(() => {
        if (state === 'looking') set(reg.installing ? 'fetching' : 'none');
        if (reg.installing) track(reg.installing);
      });
    })
    .catch(() => {
      // Offline, or no offline support here: the game starts as it is.
      if (state === 'looking') set('none');
    });
  // Settles when ok() holds, or after ms at the latest.
  const until = (ok, ms) => new Promise((resolve) => {
    let timed = false;
    const go = () => {
      if (ok() || timed) resolve();
      else waiters.push(go);
    };
    later(() => {
      timed = true;
      go();
    }, ms);
    go();
  });
  return {
    get state() { return state; },
    async beforeShow(onWait) {
      await until(() => state !== 'looking', findMs);
      if (state === 'fetching') {
        if (onWait) onWait();
        await until(() => state !== 'fetching', installMs);
      }
      // The page is about to be replaced: give the hand-over a moment. If it
      // never comes, the game starts as it is rather than not at all.
      if (state === 'switching') await new Promise((resolve) => later(resolve, switchMs));
      shown = true;
    },
  };
}

export function registerServiceWorker() {
  /* global __PROD__ */
  const prod = typeof __PROD__ !== 'undefined' && __PROD__;
  const off = { state: 'none', beforeShow: () => Promise.resolve() };
  if (typeof window === 'undefined') return off;
  if (!shouldRegister({ prod, nav: navigator, loc: location, cap: window.Capacitor })) return off;
  return watchForUpdate(navigator.serviceWorker, () => location.reload());
}
