"""Consolidate Android Play Lab profile reports into results.json and summary.md."""
import json
import os
import sys
from pathlib import Path

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
apis = json.loads(os.environ.get("APIS", "[30, 33, 35]"))
profiles = json.loads(os.environ.get("PROFILES", '["compact", "large"]'))
# Every report must contain every check of every selected suite
# (scripts/play-lab/checks.json); a missing or skipped check is a failure.
manifest = json.loads((Path(__file__).parent / "checks.json").read_text())
spec = os.environ.get("SUITES", "all").strip() or "all"
selected = [x for x in manifest["suites"] if x not in manifest.get("separate", [])] if spec == "all" else [x.strip() for x in spec.split(",") if x.strip()]
for name in list(selected):
    for need in manifest.get("needs", {}).get(name, []):
        if need not in selected:
            selected.append(need)
EXPECTED = [c for suite in manifest["suites"] if suite in selected for c in manifest["suites"][suite]]
rows = []
for api in apis:
    for profile in profiles:
        name = f"android-{api}-{profile}"
        path = src / name / "report.json"
        if not path.exists():
            rows.append({"profile": name, "result": "missing", "failures": ["no report (emulator or setup failure)"]})
            continue
        r = json.loads(path.read_text())
        skipped = {x["name"]: x.get("reason", "") for x in r.get("results", []) if x.get("result") == "skipped"}
        r["failures"] = r["failures"] + [f"check not run: {c}" + (f" (skipped: {skipped[c]})" if c in skipped else "")
                                         for c in EXPECTED if c not in r["checks"]]
        samples = r.get("samples", [])
        first, last = (samples[0], samples[-1]) if samples else ({}, {})
        g = r.get("graphics") or {}
        rows.append({
            "profile": name,
            "result": "fail" if r["failures"] else "pass",
            "failures": r["failures"],
            "checks": r["checks"],
            "viewport": r.get("viewport"),
            "touchInset": r.get("touchInset"),
            "calibrationTaps": r.get("calibrationTaps"),
            "focus": r.get("focus"),
            "titleMs": r.get("titleMs"),
            "gasHolds": r.get("gasHolds"),
            "gasMeters": r.get("gasMeters"),
            "samples": len(samples),
            "driveMeters": round(((last.get("x", 0) - first.get("x", 0)) ** 2 + (last.get("z", 0) - first.get("z", 0)) ** 2) ** 0.5) if samples else 0,
            "framesDrawn": (last.get("frames") or 0) - (first.get("frames") or 0),
            "tilesBuilt": last.get("built"),
            "tilesDropped": last.get("dropped"),
            "graphics": g,
            "frameTiming": r.get("frameTiming"),
            "consoleErrors": r.get("consoleErrors", []),
            "suites": r.get("suites"),
            "soak": r.get("soak"),
            "results": r.get("results", []),
        })
passed = sum(row["result"] == "pass" for row in rows)
(out / "results.json").write_text(json.dumps({"passed": passed, "total": len(rows), "suites": selected, "expected": EXPECTED,
                                             "profiles": rows}, indent=2) + "\n")
lines = [f"**Android Play Lab: {passed} of {len(rows)} profiles passed**", "",
         "| Profile | Result | Title ms | Gas holds | Drive m | Samples | Failures |", "|---|---|---:|---:|---:|---:|---|"]
for row in rows:
    fails = "; ".join(row["failures"]).replace("|", "/").replace("\n", " ")
    lines.append(f"| {row['profile']} | {row['result']} | {row.get('titleMs') or ''} | {row.get('gasHolds') or ''} | "
                 f"{row.get('driveMeters', '')} | {row.get('samples', '')} | {fails} |")
# One row per check: its result in each profile.
lines += ["", "| Check | " + " | ".join(r["profile"].replace("android-", "") for r in rows) + " |", "|---|" + "---|" * len(rows)]
for c in EXPECTED:
    cells = []
    for r in rows:
        v = (r.get("checks") or {}).get(c)
        # (A failed tile drive on an instance too slow to judge it: still FAIL, with the reason. suites.mjs slowInstanceNote.)
        slow = any(x.get("name") == c and x.get("infrastructure") for x in r.get("results", []))
        cells.append("pass" if v is True else ("FAIL (infrastructure: instance too slow, one re-run)" if slow else "FAIL") if v is False else "missing")
    lines.append(f"| {c} | " + " | ".join(cells) + " |")
# Frame timing while driving (emulator CPU rendering: compare rows and commits, not phones).
lines += ["", "| Driving frames | Frames | Frame p50 ms | p95 | p99 | >33 ms % | Work p50 ms | p95 | p99 | >16 ms % |",
          "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|"]
for r in rows:
    t = r.get("frameTiming") or {}
    f, w = t.get("frameMs") or {}, t.get("workMs") or {}
    cell = lambda v: "" if v is None else v
    lines.append(f"| {r['profile']} | {cell(t.get('frames'))} | {cell(f.get('p50'))} | {cell(f.get('p95'))} | {cell(f.get('p99'))} | "
                 f"{cell(f.get('over33Pct'))} | {cell(w.get('p50'))} | {cell(w.get('p95'))} | {cell(w.get('p99'))} | {cell(w.get('over16Pct'))} |")
text = "\n".join(lines) + "\n"
(out / "summary.md").write_text(text)
summary = os.environ.get("GITHUB_STEP_SUMMARY")
if summary:
    with open(summary, "a") as f:
        f.write(text)
print(text)
sys.exit(0 if passed == len(rows) else 1)
