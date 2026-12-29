// The store build (finish list C7): the bundle that goes to Google Play is
// built with PALMJACKED_STORE=1 (scripts/build.mjs defines __STORE__), and in
// it the developer code, the developer tools and the testing profile do not
// exist: the code is refused like any unknown code, a flag left in storage by
// an earlier test build is ignored, and nothing can turn them on. The web
// test site and the lab builds are not store builds. Pure: no DOM.
/* global __STORE__ */
export function storeBuild() {
  return typeof __STORE__ !== 'undefined' && !!__STORE__;
}
