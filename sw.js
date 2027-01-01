/* global __FILES__ */
/* Palmjacked service worker. Offline cache for the game's own files only.
 * Same-origin requests only; it never contacts any other site.
 * The build fills in VERSION (a hash of the files) and FILES (the list). */
const VERSION = '6da23c19b738';
const CACHE = 'rustwater-' + VERSION;
const FILES = ["./","index.html","game.js","texworker.js","fleetworker.js","carworker.js","tileworker.js","chunk-2ZYKUVXG.js","chunk-35PNWW2M.js","chunk-3E77TJB4.js","chunk-4NCWA45B.js","chunk-6ZHMKSTK.js","chunk-7CAY4IUD.js","chunk-7ERM5PXO.js","chunk-A37WQO5A.js","chunk-AEQOBBMK.js","chunk-B243I7ZQ.js","chunk-BAHSDOC6.js","chunk-BSCD6OBE.js","chunk-BVWD7WVJ.js","chunk-C3WSUVWD.js","chunk-CC4OW4QT.js","chunk-CDS5LM3Y.js","chunk-GSOLWCY2.js","chunk-IZDSSPVG.js","chunk-JVQWFMGE.js","chunk-K56FYUMN.js","chunk-KDXWLVJB.js","chunk-KLXX4KWT.js","chunk-MG55IZMD.js","chunk-MTVVD4FE.js","chunk-NU3LOXSD.js","chunk-NXL5ZX52.js","chunk-OUUW2YYL.js","chunk-PSMRSLBM.js","chunk-PWIJOO4G.js","chunk-S3O5VJYM.js","chunk-S474ZTY5.js","chunk-SR7R3E6R.js","chunk-SZDGMALT.js","chunk-T7YMY7MO.js","chunk-TSWJGPEG.js","chunk-TWDEQ2OK.js","chunk-V4FMHEDR.js","chunk-VMJB555G.js","chunk-VQD2OQGL.js","chunk-WG2RYCRE.js","chunk-WO236UQO.js","chunk-WZCPLLO4.js","chunk-XIMRE4E2.js","chunk-XKBPQAQ6.js","chunk-XNISZWD5.js","chunk-XO2G26QY.js","chunk-XRXFUGVI.js","chunk-Y5LDY3E5.js","chunk-Z54SXTU2.js","chunk-ZM3QJBSH.js","chunk-ZTJCCYA5.js","lod/baywood-grand.js","lod/causeway-xl.js","lod/citybus.js","lod/compact.js","lod/convertible.js","lod/crewcab.js","lod/crossover.js","lod/ember-428.js","lod/harbor-patrol.js","lod/keyrunner.js","lod/midsize.js","lod/minivan.js","lod/muscle.js","lod/outlaw.js","lod/pickup.js","lod/pocket-coupe.js","lod/police.js","lod/schoolbus.js","lod/sedan.js","lod/semi.js","lod/solstice.js","lod/sports.js","lod/suv.js","lod/swat.js","lod/taxi.js","lod/tradewind.js","lod/truck.js","lod/van.js","lod/vesper.js","lod/voltline-gt.js","apple-touch-icon.png","brand/wordmark.svg","credits.html","fonts/OFL-Outfit.txt","fonts/outfit-latin-400-normal.woff2","fonts/outfit-latin-700-normal.woff2","fonts/outfit-latin-800-normal.woff2","icon.svg","icons/icon-144.png","icons/icon-192.png","icons/icon-256.png","icons/icon-384.png","icons/icon-48.png","icons/icon-512.png","icons/icon-72.png","icons/icon-96.png","icons/maskable-192.png","icons/maskable-512.png","icons/monochrome-512.png","manifest.webmanifest","minyan/game.js","minyan/index.html","privacy.html","real/ground.jpg","real/wall.jpg","sky/afternoon.jpg","sky/dawn.jpg","sky/dusk.jpg","sky/manifest.json","sky/morning.jpg","sky/night.jpg","sky/noon.jpg","sky/overcast.jpg","sky/storm.jpg","sky/sunset.jpg","terms.html"];

// Optional files (icons and artwork) never decide whether the game installs.
// Everything else is needed to play and is cached all together or not at all.
const OPTIONAL = /\.(png|svg|ico|webp|jpe?g)$/i;
const mk = (f) => new Request(f, { cache: 'reload' });

async function install() {
  // A cache that already holds this version stays if the install fails.
  const existed = (await caches.keys()).includes(CACHE);
  const cache = await caches.open(CACHE);
  try {
    // One atomic step: a missing or failing play file rejects the install.
    await cache.addAll(FILES.filter((f) => !OPTIONAL.test(f)).map(mk));
  } catch (err) {
    // Drop the partial cache, unless it was there before this install (it
    // may be live); the previous version's cache is untouched (activate
    // removes old caches only after an install succeeds).
    if (!existed) await caches.delete(CACHE);
    throw err;
  }
  // Optional files one by one; a 404 or a network error is ignored.
  await Promise.all(
    FILES.filter((f) => OPTIONAL.test(f)).map(async (f) => {
      try {
        const r = mk(f);
        const res = await fetch(r);
        if (res && res.ok) await cache.put(r, res);
      } catch {
        /* optional */
      }
    }),
  );
}

self.addEventListener('install', (event) => {
  // New versions wait until the page asks for them (see src/pwa.js) so a
  // running game never has its files swapped underneath it.
  event.waitUntil(install());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('rustwater-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never touch other origins
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const page = await cache.match(new URL('index.html', self.registration.scope).href);
        if (page) return page;
      }
      return fetch(req);
    }),
  );
});
