"""Consolidate Android Play Lab profile reports into results.json and summary.md."""
import json
import os
import sys
from pathlib import Path

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
apis = json.loads(os.environ.get("APIS", "[30, 33, 35]"))
profiles = json.loads(os.environ.get("PROFILES", '["compact", "large"]'))
rows = []
for api in apis:
    for profile in profiles:
        name = f"android-{api}-{profile}"
        path = src / name / "report.json"
        if not path.exists():
            rows.append({"profile": name, "result": "missing", "failures": ["no report (emulator or setup failure)"]})
            continue
        r = json.loads(path.read_text())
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
            "consoleErrors": r.get("consoleErrors", []),
        })
passed = sum(row["result"] == "pass" for row in rows)
(out / "results.json").write_text(json.dumps({"passed": passed, "total": len(rows), "profiles": rows}, indent=2) + "\n")
lines = [f"**Android Play Lab: {passed} of {len(rows)} profiles passed**", "",
         "| Profile | Result | Title ms | Gas holds | Drive m | Samples | Failures |", "|---|---|---:|---:|---:|---:|---|"]
for row in rows:
    fails = "; ".join(row["failures"]).replace("|", "/").replace("\n", " ")
    lines.append(f"| {row['profile']} | {row['result']} | {row.get('titleMs') or ''} | {row.get('gasHolds') or ''} | "
                 f"{row.get('driveMeters', '')} | {row.get('samples', '')} | {fails} |")
text = "\n".join(lines) + "\n"
(out / "summary.md").write_text(text)
summary = os.environ.get("GITHUB_STEP_SUMMARY")
if summary:
    with open(summary, "a") as f:
        f.write(text)
print(text)
