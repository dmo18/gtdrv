# Archived branch: claude/render-perf-ab

The branch was deleted on 2026-12-18 with D's approval (stale-branch cleanup).
Its two commits never reached the default branch. They no longer apply
cleanly to render-perf.yml (the integration branch has since changed the
same steps), so they are kept here as patches. Apply with `git am` if needed.

```diff
From f6f2f63a66125d806686f074c0d832bd4119ef5e Mon Sep 17 00:00:00 2001
From: Claude <noreply@anthropic.com>
Date: Thu, 17 Dec 2026 20:42:49 +0000
Subject: [PATCH 1/2] Render perf A/B: install the browser; a failed drive
 fails its step

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_018iGo173D3QHo99NSb6dM5N
---
 .github/workflows/render-perf.yml | 9 +++++++--
 1 file changed, 7 insertions(+), 2 deletions(-)

diff --git a/.github/workflows/render-perf.yml b/.github/workflows/render-perf.yml
index 7d501cc..6d7ef7d 100644
--- a/.github/workflows/render-perf.yml
+++ b/.github/workflows/render-perf.yml
@@ -31,14 +31,19 @@ jobs:
           node-version: '22'
           cache: npm
       - run: npm ci
+      - run: npx playwright install --with-deps chromium
       - name: Base tree
         run: |
           git worktree add ../base "origin/${{ github.base_ref || 'claude/project-thread-aw6maj' }}"
           ln -s "$PWD/node_modules" ../base/node_modules
       - name: Base drive
-        run: node scripts/perf-phonecheck.mjs --root ../base --passes 3 --quiet --out base.json | tail -12
+        run: |
+          set -o pipefail
+          node scripts/perf-phonecheck.mjs --root ../base --passes 3 --quiet --out base.json | tail -12
       - name: This change
-        run: node scripts/perf-phonecheck.mjs --passes 3 --quiet --out head.json | tail -12
+        run: |
+          set -o pipefail
+          node scripts/perf-phonecheck.mjs --passes 3 --quiet --out head.json | tail -12
       - name: Table
         if: always()
         run: node scripts/render-perf/compare.mjs base.json head.json | tee -a "$GITHUB_STEP_SUMMARY"
-- 
2.43.0


From d5706af3da5944db5fc0278884013f18e106ae51 Mon Sep 17 00:00:00 2001
From: Claude <noreply@anthropic.com>
Date: Thu, 17 Dec 2026 21:31:25 +0000
Subject: [PATCH 2/2] A/B workflow: both drives run, failed URLs named

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_018iGo173D3QHo99NSb6dM5N
---
 .github/workflows/render-perf.yml | 3 +++
 scripts/perf-phonecheck.mjs       | 7 +++++--
 2 files changed, 8 insertions(+), 2 deletions(-)

diff --git a/.github/workflows/render-perf.yml b/.github/workflows/render-perf.yml
index 6d7ef7d..ce9274c 100644
--- a/.github/workflows/render-perf.yml
+++ b/.github/workflows/render-perf.yml
@@ -4,6 +4,8 @@ name: Render perf A/B
 # on this change, one after the other on the same runner, and a table of
 # main-thread frame time, draw and step cost and bytes sent to the GPU.
 # Report only (runner speed varies; read the change, not the absolute ms).
+# A drive that fails its own checks (page errors) still writes its numbers,
+# so the other drive and the table run anyway.
 on:
   workflow_dispatch:
   pull_request:
@@ -41,6 +43,7 @@ jobs:
           set -o pipefail
           node scripts/perf-phonecheck.mjs --root ../base --passes 3 --quiet --out base.json | tail -12
       - name: This change
+        if: always()
         run: |
           set -o pipefail
           node scripts/perf-phonecheck.mjs --passes 3 --quiet --out head.json | tail -12
diff --git a/scripts/perf-phonecheck.mjs b/scripts/perf-phonecheck.mjs
index 669291a..1302327 100644
--- a/scripts/perf-phonecheck.mjs
+++ b/scripts/perf-phonecheck.mjs
@@ -177,7 +177,9 @@ function installTimers(cfg) {
     D.tree = null;
     // Draws per frame by pass, material and object (renderBufferDirect: the shadow pass has no scene).
     const R = g.renderer, rbd = R.renderBufferDirect;
-    D.draws = { frames: 0, main: 0, shadow: 0, mats: 0, byObj: {} };
+    D.draws = { frames: 0, main: 0, shadow: 0, mats: 0, progs: 0, byObj: {} };
+    const up = gl.useProgram;
+    gl.useProgram = function counted(p) { D.draws.progs++; return up.call(gl, p); };
     const matsSeen = new Set();
     let lastFrame = -1;
     R.renderBufferDirect = function counted(cam, sc, geo, mat, obj, grp) {
@@ -522,6 +524,7 @@ async function main() {
       const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
       page.on('pageerror', (e) => errors.push(String(e)));
       page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
+      page.on('response', (r) => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
       const cdp = await page.context().newCDPSession(page);
       if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });
       await page.goto(url);
@@ -589,7 +592,7 @@ async function main() {
         const dr = await page.evaluate(() => window.__pcr.draws);
         if (dr) {
           const f = Math.max(1, dr.frames);
-          console.log(`  draws a frame: main ${(dr.main / f).toFixed(0)}, shadow ${(dr.shadow / f).toFixed(0)}, distinct materials ${(dr.mats / f).toFixed(0)}`);
+          console.log(`  draws a frame: main ${(dr.main / f).toFixed(0)}, shadow ${(dr.shadow / f).toFixed(0)}, distinct materials ${(dr.mats / f).toFixed(0)}, program switches ${(dr.progs / f).toFixed(0)}`);
           for (const [k, n] of Object.entries(dr.byObj).sort((x, y) => y[1] - x[1]).slice(0, 30)) console.log(`  draw ${(n / f).toFixed(1).padStart(6)}  ${k}`);
         }
         const tr = await page.evaluate(() => window.__pcr.tree);
-- 
2.43.0

```
