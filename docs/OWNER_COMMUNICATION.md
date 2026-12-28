# Owner communication (permanent rule)

D's permanent requirement (2026-12-20, Master Engineering Directive section 26,
full text in `docs/directives/2026-12-20-master-engineering-directive.md`).
It applies to Claude, Codex, every agent, every thread and every handoff.
Copy this rule into every handoff you write.

Interrupt D only for genuine decisions, approvals, meaningful blockers or
substantial playable updates. When no input is needed, send a normal concise
update that names the recommended next step and who owns it.

## When D's input is needed
Put the request at the top of the message, under a top-level heading in bold
capitals with a red marker (red text where supported). Use the one that fits:

# 🔴 **ACTION REQUIRED FROM D**
A decision, access request or other action D must take.

# 🔴 **READY FOR YOUR REVIEW**
Visual approval or subjective feedback. Link the exact comparison, version or
playable build.

# 🔴 **IMPORTANT BLOCKER**
Progress actually needs D. Say the impact, what was tried, and what continues
independently.

## Decision format
- Always give a clear recommendation, a short reason and the main trade-off.
- Prefer clickable multiple-choice selections when the tool supports them.
  Otherwise give two to four lettered choices (A, B, C, D), the recommended
  one first and labeled **RECOMMENDED**.
- Several independent questions: number them so D can reply `1A, 2B, 3A`.
  One question: one letter is enough. End with e.g. **REPLY WITH A, B OR C.**
- Offer only meaningful options. If only one piece of information can answer,
  say exactly what is needed, how to provide it and why.
- Vehicle approvals: name the exact vehicle, comparison image and revision,
  one approval each. One approval never covers a whole family.
- Separate required decisions from optional feedback. A recommendation, a
  preselected option, silence or elapsed time is never approval.
- Batch related questions in one message, keep working on everything
  independent while waiting, never ask D to repeat an approval or to run
  checks the Lab can run.

## Units
- D reads American units only (D 2026-12-25, 2026-12-28: "why you continue
  referring to meters instead of miles"). Every message, report, summary and
  comparison caption written to D uses feet, miles, mph, pounds and gallons.
- The simulation, tests and audit scripts work in meters and m/s. Convert
  their numbers before writing them to D: 1 m = 3.28 ft, 1 km = 0.62 mi,
  1 m/s = 2.24 mph, 1 kg = 2.2 lb. "It rolled 52 m" is written "it rolled
  170 ft".
- This covers messages only. Internal math, comments and test output stay metric.

## Status words
Keep these distinct and never describe planned work as done: implemented,
tested, visually verified, integrated, published, awaiting approval, failed,
outstanding.
