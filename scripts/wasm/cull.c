// The cell visibility test of src/render/boxcull.js (CellMesh.seen), for
// browsers that run JavaScript without its optimizer (A1 speed work, stage 4).
// The same arithmetic in the same order as the JavaScript, in doubles, so
// the answer is the same to the bit: test/cullwasm.test.js.
//
// Built by scripts/wasm/build.sh into src/render/cullwasm.bytes.js.

// The six planes of the view: normal x, y, z and the constant (set by JavaScript).
double PLANES[24];
// The answer: the first seen run's start, and the end of the last.
double OUT[2];

double *planes(void) { return PLANES; }
double *out(void) { return OUT; }

// r: n runs of 8 doubles (index start, index count, box min x y z, max x y z).
// Only runs whose start is in [from, to) count; the boxes stand (tx, ty, tz) further.
int seen(const double *r, int n, double from, double to, double tx, double ty, double tz) {
  double a = -1, b = -1;
  for (int i = 0; i < n; i++, r += 8) {
    if (r[0] < from || r[0] >= to) continue;
    const double x0 = r[2] + tx, y0 = r[3] + ty, z0 = r[4] + tz;
    const double x1 = r[5] + tx, y1 = r[6] + ty, z1 = r[7] + tz;
    int in = 1;
    for (int p = 0; p < 24; p += 4) {
      const double nx = PLANES[p], ny = PLANES[p + 1], nz = PLANES[p + 2];
      // (three.js Frustum.intersectsBox: the box's corner furthest along the plane's normal.)
      const double px = nx > 0 ? x1 : x0, py = ny > 0 ? y1 : y0, pz = nz > 0 ? z1 : z0;
      if (nx * px + ny * py + nz * pz + PLANES[p + 3] < 0) { in = 0; break; }
    }
    if (!in) continue;
    if (a < 0) a = r[0];
    b = r[0] + r[1];
  }
  OUT[0] = a;
  OUT[1] = b;
  return a >= 0;
}
