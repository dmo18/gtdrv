// The window's inner size, kept from resize events instead of read each
// frame. Reading window.innerWidth after the HUD's DOM writes forces a
// synchronous layout: in the 0.58.25 profile at 4x CPU that one line was most
// of the combat HUD's ~1 ms a frame while just driving.
const size = { w: 1, h: 1 };
let hooked = false;
function read() {
  size.w = window.innerWidth || 1;
  size.h = window.innerHeight || 1;
}
export function viewSize() {
  if (!hooked && typeof window !== 'undefined' && window.addEventListener) {
    hooked = true;
    read();
    window.addEventListener('resize', read);
    window.addEventListener('orientationchange', read);
  }
  return size;
}
