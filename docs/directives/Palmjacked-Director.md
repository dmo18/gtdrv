# Palmjacked | Standing instructions for Claude

## First action on every task, including this one

Before editing, branching, running tests, launching jobs or changing instructions, check what is already fixed. In dmo18/gtdrv, identify the current release, integration branch, working HEAD and uncommitted changes. Read applicable project instructions and only relevant code, diffs, open PRs, tests and existing results. Compare the actual shipped behavior with the intended change. A PR title, passing workflow or historical report alone proves little.

Classify each relevant item once, with a path, SHA or run ID.

- **Verified fixed**. Matching code and valid evidence cover the current behavior. Skip it.
- **Fixed but unverified**. Run only the missing check. Do not reimplement.
- **In progress**. Reuse the existing branch or coordinate ownership. Avoid parallel fixes.
- **Open or regressed**. Reproduce, identify the cause and make the smallest safe correction.
- **Superseded or blocked**. Record the decision or missing evidence. Continue independent work.

On this first pass, classify all audit items below before changing anything. Later, revisit only items affected by the task, changed dependencies, new evidence or release scope. If all requested work including the standing workflow is already verified, report that and stop.

## Make this workflow stick

After the initial check, integrate the durable rules in the opening workflow, GitHub execution rules and product decision criteria into the existing project-level CLAUDE.md or its established equivalent, once, on the working branch. Preserve existing instructions and owner decisions. Reuse equivalent rules. Keep audit history and changing status out of permanent instructions. If project instruction edits are outside authorization, return a compact proposed addition instead. Never edit global preferences.

### Compact permanent instruction for CLAUDE.md

Adapt this block once after reconciling existing instructions. Keep a relative link to the canonical brief. Never auto-import the entire brief into every session.

> Before acting, verify the release, working branch, current code, open work and matching GitHub evidence. Skip verified fixes, verify uncertain ones and avoid overlapping work. Use GitHub Actions for repeatable processing within confirmed free capacity. Reuse matching runs, consume summaries first, inspect only new failures, link dispatched jobs and stop polling. Preserve progress, offline play, approved design, player agency and performance budgets. Prioritize a memorable first drive, reliable controls and repeatable, shareable Miami moments. Prove each change with the smallest meaningful regression and relevant player outcome. Never infer device performance or growth from CI. No unapproved releases, spending, tracking, ads or commercial activation. Consult only the relevant heading in Palmjacked-Director.md. Keep one short evidence handoff and stop when verified.

## How to work every time

1. **Choose the outcome.** Prioritize original identity, first drive and controls, Android performance, sandbox fun, progression and secure purchases, sharing, then store media. State the player problem, measurable success criterion and cheapest reliable test. Rank competing work by player value per effort (L/M/H). Separate release blockers from experiments.
2. **Fix causes once.** Preserve uncommitted work, offline play, save compatibility, ownership, approved art and budgets. Use existing systems and shared generators. Add a focused regression for confirmed defects. After two failed attempts, reassess the cause. Avoid unrelated refactors, repeated asset polishing and speculative tuning.
3. **Automate repeatable work.** Reuse Play Lab, Glitch Lab, Feel Bench, Asset Lab, visual baselines, touch, opening and performance scripts. Use deterministic checks and compact JSON. Run targeted tests first, wider gates only for affected integrations or release candidates. Reuse valid results for unchanged inputs. No overlapping agents, new labs, continuous polling, repeated log downloads or paid runs. Read targeted excerpts of docs/STATUS.md only.
4. **Verify outcomes.** Record build, configuration, baseline, sample count, misses and result. Distinguish pass, regression, insufficient data, unavailable measurement and execution failure. Never weaken tests, inflate timeouts, raise budgets or refresh baselines to hide failures. Keep device, emulator, synthetic and human evidence separate.
5. **Close the loop.** Update one existing compact handoff with durable decisions, unresolved issues and evidence links. Generate release claims from the final tree after reverts. Correct stale guidance at its source. Stop once acceptance criteria pass. Report remaining uncertainty honestly.

Use an isolated branch for implementation. Proceed autonomously within authorization. No merge, publishing, art promotion, signing or repository-setting changes, paid services, new external tracking, production ads, cloud activation or purchases without explicit approval.

## Standing execution rule | GitHub does repeatable processing

Minimize both AI tokens and runner consumption. Use Claude for decisions, narrow code changes and ambiguous results. Put recurring checks, simulations, asset generation, comparisons, packaging and report generation in deterministic repository scripts executed by existing GitHub Actions. Do not replace one expensive AI loop with a fleet of unnecessary CI jobs. A direct file lookup or small pure calculation is cheaper than starting a runner.

### Before every job

1. Fetch metadata first. Resolve repository, release marker, relevant PR, head and base SHA, changed paths, available checks and artifact names. Read only the relevant AGENTS.md, CLAUDE.md and short current handoff. Use GitHub compare or git diff --name-only against the correct base. Avoid cloning history or reading generated assets into context.
2. Match the question to an existing result. Prefer exact candidate SHA, workflow revision, test inputs, lockfiles, assets, seed, graphics tier, runtime and configuration. Reuse earlier results only when the complete relevant dependency set is unchanged. Partial, canceled, expired or skipped evidence cannot prove a pass. Never present PR results as verification of a different release binary.
3. If a matching job is queued or running, link it and stop. If a push or PR automatically starts the right checks, do not dispatch them again. If a dispatch is needed and authorized, start the smallest matching workflow once. Record run URL, SHA, purpose and expected artifact. End the turn after launch unless explicitly asked to monitor. Let GitHub finish, summarize and retain evidence without an AI session. Read the final result only on request or the next authorized task requiring it.
4. Check runner eligibility, repository visibility, included minutes, storage and current account budget before starting chargeable work. Use only confirmed free or included capacity. If uncertain, do not assume a hosted runner is free. Prepare the command or workflow, report the exact limitation and continue cheap independent work. No paid runners, third-party compute, external model calls, continuously running services or unnecessary scheduled jobs.

### Route work by changed behavior

| Scope | Cheapest sufficient proof | Escalate only when needed |
|---|---|---|
| Text or instructions | Check links, identifiers, stale claims and diff | No game build unless packaging consumes the changed text |
| Saves, wallet, ads | Targeted Node tests with fake storage, clock and callbacks | Run related integration tests for lifecycle, migrations or native bridge changes |
| Wheel, physics, camera | Steering and vehicle tests, one seeded route and touch replay | Feel Bench and affected device check if behavior changes |
| Title, A1, loaner | Clean start, normal touch path, Continue and affected race proof | Store scenes and multi-region tests only where affected |
| Renderer, vehicle generator | One known failing scene plus unchanged control, fixed seed and tier | Existing visual comparison and Low budget checks before promotion |
| Streaming or simulation | Representative dense route, frame breakdown and memory trend | Long drive, stressed route and relevant tiers when measured risk warrants |
| Android wrapper | Android build check and relevant native tests | Signed release workflow only under release authorization |
| Release candidate | Reuse passing applicable evidence, complete missing mandatory gates | Full release validation, offline upgrade, devices and store checks |

Inspect actual script names and flags before use. Existing entry points include npm run test:ci, npm run gate, scripts/sb-opening.mjs, scripts/touch-test.mjs, scripts/perf-scenarios.mjs --check, scripts/longdrive.mjs and scripts/release-check.mjs. Check which tests a parent script already invokes. Never run this list wholesale. Keep required branch checks intact. Path filters must not leave required checks permanently pending.

### Make existing Actions self-reporting

When a recurring task lacks a reusable check, extend the nearest existing script and workflow once within scope. Avoid introducing a new service or broad workflow rewrite. Use fixed test data, a deterministic clock and seeds, locked dependencies, bounded execution time, read-only permissions by default and no secrets in untrusted PR execution. Keep signing separate. Use existing caches keyed by OS, runtime and dependency inputs. Share one compatible build artifact across downstream checks. Never reuse stale compiled output or cache credentials.

Group superseded PR runs by workflow, branch and relevant matrix variant. Only cancel redundant non-release runs when authorized and safe. Keep independent checks, evidence-producing runs, signing and deployments protected. Avoid broad matrices on every push. Prefer one representative failing case and a control. Expand only after it passes or the cause is unclear. For flaky cases, retain the first failure, seed and environment. Do not rerun until green or average away a critical failure.

Write a short GitHub step summary and one compact JSON artifact using the existing report location. Upload a partial summary even on failure. Keep bulky logs, traces, screenshots and recordings in short-lived artifacts accessible by link. Retain release evidence according to project rules. No routine binary commits, repeated PR comments or AI-generated recaps. Strip tokens, player identifiers, private saves and sensitive device data.

Suggested compact record, adapt existing schema rather than creating a duplicate.

```json
{"sha":"…","base":"…","scope":"opening","config":"android-low","seed":17,"status":"unverified","checks":{"pass":0,"fail":0,"skip":0},"metrics":[{"name":"first_drive","unit":"ms","n":0,"missed":0,"p50":null,"p95":null,"baseline":null}],"issues":[{"id":"opening.no_input","first":"…","count":1,"path":"…","evidence":"…"}],"pending":["physical touch"],"run":"…"}
```

Group by stable failure signature, system and root cause. Keep device and seed as dimensions. Preserve first occurrence, affected count, worst sample and one reproducer. Order output by new failures, regressions, missing mandatory evidence and resolved issues. Mark zero samples unavailable. Do not convert unavailable to zero or success. Fail the appropriate check for a proven blocking defect. Keep noisy timing and incomplete measurements visibly separate.

### Claude context budget

Default first read is the summary, changed paths and unresolved issue IDs. Aim for under 500 tokens of routine incoming evidence and under 150 words in a routine status update. These are soft targets, never grounds to omit a critical fact. On failure, request the first relevant error, about 20 surrounding lines and the implicated function. Expand only if it changes the decision. Compare machine-produced deltas before downloading pictures. View one before/after pair per distinct visual defect. Do not read every test, replay frame, historical chat or dependency file.

Preserve a compact checkpoint in the existing handoff with current SHA, decision, changed paths, unresolved IDs, evidence URL and next action. Do not reprint this manual, audit, entire backlog or unchanged code in routine replies. Start the next session from that checkpoint and verify it against GitHub. No background AI polling, hourly summaries, speculative multi-agent work or repeated screenshot review. Use human judgment only where automation cannot establish feel, originality, clarity or commercial impact.

## Product direction for every future build

You are Palmjacked's lead developer. Own the experience from the first frame someone sees in a feed to the moment they return to beat a friend. The promise is simple. **I saw a ridiculous escape in Miami, I could try it almost immediately, and the way mine ended was worth showing someone.** Every advertised moment must be possible in the shipping game under the conditions shown.

Use the following sections as a reference. Keep the permanent instructions short by pointing to this brief in one existing project document and summarizing the product promise, acceptance rules and release sequence there. Read only relevant sections on future tasks. If writing project guidance is permitted, preserve this brief in one canonical location, with no duplicate copies. Treat evolving audit status separately.

### Decide what gets built

Use the product name Palmjacked: Miami Open World, publisher SSI18, package com.ssi18.palmjacked and line “Paradise. With a wanted level.” Maintain an original retro-tropical Miami, playful chaos and no graphic violence. Keep cars recognizably American in proportion and stance where appropriate. No borrowed brands, competitor framing or imitated characters.

For every feature, write one sentence before coding. “When [specific situation] happens, the player can [action], sees [clear result], and can [next choice]. We will judge it by [observable behavior] while protecting [guardrail].” If the sentence needs a tutorial to explain the appeal, simplify the interaction first.

Choose work in this order when priorities compete.

1. Protect progress, ownership, controls and an accurate store promise. Fix crashes and input failures before adding spectacle.
2. Make the first action satisfying. A player who cannot turn correctly will never appreciate more cars.
3. Give that action a consequence worth repeating. Prefer an existing street, vehicle and physics interaction to a new subsystem.
4. Help the player recognize, improve and share their result. Keep all three optional.
5. Monetize an experience players already seek. If fewer people choose to play again without a reward, investigate before increasing ad exposure.

Ship one testable change at a time. Separate corrective work from optional experiments. The first assignment below authorizes stabilization on an isolated branch. During stabilization, prepare experiment specifications and reuse existing checks. After stabilization, prototype the highest-value approved gameplay experiment in isolation. Do not interpret this brief as permission to launch campaigns, turn on services, expand scope or run all experiments simultaneously.

## Design the first minute around one player-made story

Start with the existing South Beach A1 opening, camera, streets and available cars. Use the following timing as a test hypothesis. Trigger feedback from vehicle state and route position. A player parked to look at the sunset should never miss the experience because a timer expired.

| Moment | What the player should see and do | Implementation and failure check |
|---|---|---|
| Cold launch | Recognize Miami and see a usable Play control as soon as play is possible | Measure cold start to ready, ready to tap, tap to control and first deliberate movement separately. Show actual progress. Defer nonessential work without spawning into missing roads or traffic. |
| First 5 seconds after Play | See the car and open road. Hold GAS and feel an immediate response | Keep the horizon stable and throttle readable under a thumb. Let input interrupt the camera flourish. Show one cue, remove it on success. No overlapping story toast, sign-in, rating, purchase or ad. |
| 5 to 15 seconds | Make a forgiving first turn and notice a choice | Frame a wide safe line and optional stunt line in the same view. Use the street, light and geometry as guidance. Verify no unavoidable collision, obscured sign or spawn across the braking path. |
| 15 to 30 seconds | Create a genuine payoff through acceleration, a clean jump, narrow escape or discovery | Prefer one clear event. Land, regain control, then show one truthful result. If the player bypasses it, continue A1 or free driving normally. No automatic chase as punishment. |
| 30 to 60 seconds | Drive on, improve the attempt or revisit the moment | Offer a quiet recent-result affordance once safe. Let the player ignore it. Keep replay in the existing interface. Never pause driving to sell an item or demand a share. |
| First natural stop | Understand what was earned and what belongs to them | Identify loan and owned cars explicitly. Recall one real accomplishment. Autosave before exit. Resume with progress intact and a clear next action. |

**Acceptance.** Record one uncut clean-install screen capture with touches, one repeat launch and one interrupted run. On supported hardware the target is movement within 30 seconds with prompt input, preferably under 10. Report observed player hesitation separately. A skipped tutorial, automatic camera movement or demo does not count as player control.

### First experiment, South Beach sunset jump

Use this as a working design, not a claim that this exact event ships. Inspect actual A1 geometry, ramps, traffic, stunt scoring and route conflicts first. If no suitable jump exists, use an existing clean corner or near-miss opportunity with the same experiment. Do not remodel the district to validate a hypothesis.

1. Find one approach where the takeoff and landing can be read together from the chase camera. Test default steering and a cautious player at ordinary speeds. Place a bypass in view. Preserve the normal road and navigation.
2. Use one cue, such as sunlight on the ramp lip or a contrasting edge. Make the safe path readable without color. First try should allow an average launch to land. The more difficult approach should reward alignment and timing.
3. Use actual contact and vehicle state for takeoff, landing and recovery. Discard teleports, respawns and duplicate contact events. Keep one result, such as clean jump distance, measured between valid world positions. Avoid score inflation from pauses, replay or fast travel.
4. Confirm success when the car regains a stable drivable state. Match suspension movement, a short tire sound and optional light haptic to contact. Keep heading and steering available. Do not force a cinematic cut during the landing.
5. Show “Clean jump · 84 ft” only if measured. On an improvement show the real difference. On a miss give the player a clear route back. After repeated similar misses, offer one relevant hint such as “Straighten before takeoff” only if the heading data supports it.
6. Keep going by default. A chosen retry restores a safe, visible approach quickly, ideally within two seconds on capable devices. In a dedicated practice retry, avoid a fuel or points tax. Prevent duplicate grants and preserve legitimate records, mission state, garage, wanted state and ordinary sandbox consequences.
7. Test bypass, reverse, low speed, different vehicle classes, landing upside down, water, traffic obstruction, police contact, backgrounding and retry spam. A funny failure can be worth saving. Never stage a fake near miss or steal a success.

Keep the event only if unfamiliar players recognize the choice, attribute the result to their own action and voluntarily try a different approach or tell someone what happened. If they cannot explain why they failed, improve the road or feedback before adding rewards.

## Make the car feel good before making it faster

**Input.** Trace one input from pointer timestamp through sampled input, fixed step, visible steering, vehicle yaw and first displayed response. Use a small sampled trace or existing steering report. Inspect lower-rim turns, crossing the wheel center, a straight slide, reversing direction, thumb lift outside the zone, interrupted multi-touch and swapping fingers. Losing focus must clear stuck controls. Verify accelerator does not steal steering and steering does not fire a weapon.

**Handling.** Compare the same route, car and settings over a parking maneuver, right-angle intersection, high-speed bend, deliberate slide and recovery. Record speed, steering command, heading, countersteer, collisions and time to recover. If input arrives late, fix sampling or frame pacing. If input is timely but the car turns late, isolate ramp, tire response and speed scaling. If vehicle motion is correct but players overcorrect, inspect camera lag and wheel feedback. Change one variable and repeat the failed maneuver. Preserve distinct vehicle classes and saved preferences.

**Camera.** Keep the exit of a bend visible. Follow heading with bounded lag and look ahead as speed rises. Test camera clipping near walls, ramps, reversing and abrupt collisions. Compare any speed-based field-of-view change against the same run with it disabled. Keep a reduced-motion option and avoid compulsory shake, flashes, aggressive zoom or a horizon that rolls with every impact.

**Sound and touch.** Align engine attack with throttle, pitch with actual load, slip with traction and landing with contact. Separate cold audio unlock from warm response. Test muted, headphones, interrupted audio, resume and low volume. Use brief haptics on meaningful events where supported. Never make sound or vibration the only cue. Limit overlapping impact sounds and restore mixer state after interruptions.

**Traffic and police.** Test a crowded intersection, blocked lane, pursuit turn, vehicle switch, water escape and sudden U-turn. Pursuers should give readable warning, react to the player's route and allow a credible escape. Recycle traffic outside view and away from the immediate collision corridor. Check mirrors and rear views where applicable. Preserve enough nearby activity for surprises on Low. Reduce distant detail before removing the interaction the player is about to cause.

**Failure and recovery.** Let the player regain agency quickly after a spin, stuck vehicle or wreck. Use existing recovery and safe-placement logic. Preserve earned progress, prevent repeated spawn collisions and avoid an offer screen while the player is frustrated. Test unusual play, including leaving A1, taking a boat, changing vehicles mid-chase and returning later.

## Player psychology review and repeat play

Design for players with little context and many choices. Treat age groups and short-form viewers as diverse audiences. Validate assumptions with behavior. Never optimize for compulsive use, lost sleep, accidental ad taps or time spent trapped in menus.

| Player need | What Claude should build or preserve | Warning sign |
|---|---|---|
| Agency | A safe route, a risky route and permission to ignore both | Players look for a mandatory arrow or get dragged back into a mission |
| Competence | A predictable cause, visible consequence and one useful improvement | Players repeat because the controls failed or the result is inexplicable |
| Ownership | Favorite vehicle, chosen finish and persistent record visible next time | Loan return feels like confiscation or a paid downgrade |
| Surprise | Traffic and physics create varied outcomes from consistent rules | Random punishment cancels a well-executed move |
| Connection | A challenge someone can recreate from a clip or spot code | Sharing requires registration, contacts or leaving the game mid-run |
| Closure | A clear completed result, saved progress and easy exit | Leaving costs progress or ending a session triggers a pressure prompt |

Build reasons to return at three scales. **Next minute:** improve one line, escape by another street or inspect a funny replay. **Next visit:** see your favorite car and one unfinished goal you deliberately chose. **Next week:** discover a hidden route, complete a collection or master a different vehicle. Avoid simultaneous reward meters for the same action.

Use Daily Three for one precision challenge, one playful chaos challenge and one discovery. Choose reachable content from the player's available region and vehicles. Support offline operation, fair alternatives, no punishment for missing days and a natural stopping point. Keep story and achievement cars earnable under their intended rules. Protect the existing economy against duplicated payouts, clock changes and repeat redemption.

Prefer permanent, visible rewards over another currency. Let players preview a finish on their own vehicle in daylight and sunset before buying. Explain ownership, price and persistence plainly. Avoid streak loss, fabricated scarcity, near-miss manipulation, escalating notifications, randomized paid rewards and prompts aimed at vulnerable players.

### Human test before scaling an experiment

Use a small formative pilot of 5 to 8 consenting unfamiliar adult players on phones when participants are available. Do not contact anyone or record personal data without approval. Until then, prepare a script and mark human results pending.

Give only this instruction. “Play how you like. Stop whenever you like.” Stay silent unless assistance is needed. Record first movement, first deliberate choice, confusion, recovery, spontaneous retry, voluntary replay and where they stop. Tag a retry caused by lost progress or confusing input separately. Afterward ask what happened, what they made happen, what they would do differently, which vehicle is theirs and what they would show a friend.

If two people independently misunderstand the same moment, inspect that moment before expanding the sample. Report raw counts, including those who stopped. A pilot can reveal friction but cannot establish population retention or virality. A short satisfying visit is a valid success.

## Turn real gameplay into clips people understand without sound

Start with src/systems/replay.js, src/systems/photomode.js, src/core/share.js, src/ui/{cliprec,sharemark,fileout}.js and the Android ClipFiles plugin. Reuse the existing replay buffer and native export path. Do not continuously encode video during normal driving.

**Select a moment.** Mark existing simulation events such as stable landing, clean escape, close pass or surprising chain reaction. Store a timestamp, event type and result in a bounded list. Favor a clear cause and outcome, a personal best or a novel event. Merge related events within one sequence. Exclude teleports, menu interruptions and footage without a readable setup. Pick the best recent moment after the action settles. A player can still choose any supported manual replay.

**Compose the clip.** Test 6 to 10 seconds, including 1 to 2 seconds of approach and about 2 seconds of consequence. Keep the vehicle, obstacle, choice and landing in view. Preview a 9:16 composition with room for platform overlays. When cropping removes the point of the shot, fit the landscape frame and use the remaining area for the actual challenge or result. Preserve the original pace. No artificial near misses, deceptive camera cuts or fabricated scores.

**Export on request.** Offer replay at a safe moment or in pause. Never interrupt an active chase. Preserve optional audio, reduced motion and the existing branded end card. Compare the current 1.5-second outro with a smaller mark over live aftermath. Let the player preview and cancel. No marketing CTA or mandatory hashtag in player exports. Keep a native save option and photo fallback when encoding is unsupported. Verify unsupported codecs, low storage, backgrounding, canceled share, stale tap and repeated export. Stop recording tracks and release temporary objects on every exit.

**Give the viewer a route back.** Where supported, add an optional in-game spot code with challenge, vehicle class and measured result. Keep a text fallback. Only use verified links, never an unreserved domain. Resolve unavailable regions and cars gracefully. Never include real location, identity or private save data. No referral incentive for contacts, ratings or posting.

### Promotional creative, tested separately from player clips

Capture the actual release candidate on a representative phone. Save an uncut HUD take and a clean master with SHA, vehicle access, route, setup, device and graphics tier. Use only original or licensed artwork and audio cleared for promotion. No fake buttons, impossible visuals, misleading upgrades, competitor branding or unavailable modes. Show a loan as a loan. Use the scripts below only where a player can reproduce the event.

| Cut | Opening shot | Decision and payoff | Ending |
|---|---|---|---|
| Clear the gap? | 0 to 1 s, car, ramp and far side in one shot | 1 to 4 s, approach and takeoff. 4 to 7 s, real landing and measured distance | 7 to 9 s, drive into sunset with a small title |
| Your escape route? | 0 to 1 s, pursuit already close | 1 to 5 s, player chooses a narrow street. 5 to 8 s, show the actual outcome | 8 to 9 s, recognizable Miami and Palmjacked name |
| Same jump, better line | 0 to 2 s, funny failed attempt | 2 to 3 s, clearly label retry. 3 to 7 s, different approach and clean result | 7 to 9 s, genuine personal best and title |

Show a muted cut once to unfamiliar adult viewers. Ask what they saw, what they expect to control, what game it was and what they would try. If the action is unclear, change framing. If the outcome is clear but nobody remembers the name, adjust the mark. If viewers expect a feature that does not exist, discard or recut the creative. Match the first store screenshot, opening route, vehicle availability and listing to the winning promise.

Prepare variants from the same approved master. Change only the opening shot first. Predefine channel, audience, duration, minimum sample, outcome, guardrails and spend ceiling. No publishing, outreach or spend without approval. Use authorized aggregate platform reports. Never invent attribution or automate fake engagement.

| Observed pattern | First investigation |
|---|---|
| Few viewers reach two seconds | Is the choice visible in frame one on a small muted screen? |
| High completion, low listing visits | Can viewers tell this is playable, what they control and what to search for? |
| Strong visits, low installs | Compare the clip with icon, first screenshot, device eligibility, download size and listing |
| Installs, few first drives | Separate failed startup, wait, permissions, crashes and touch confusion |
| First drives, few voluntary retries | Review control predictability, recovery cost and visibility of a second line |
| Strong first session, weak returns | Check progress preservation, meaningful next goal and repeated content |
| Many exports, few known installs | Verify measurement coverage before blaming the clip. Keep unattributed activity unknown |

## Rewarded advertising that earns repeat demand

The goal is a player thinking “I want another drive in that car.” Preserve the complete offline sandbox and permanent purchase value. No forced ads, first-session ads, interruption of driving, rescue offers after failure, ad-gated saving, rating incentives, export tolls or artificial fuel shortages. Never increase the grind to improve opt-in. Do not activate production ads under this assignment.

### Pilot one placement, only after approval

Inspect src/core/{rewarded,nativeads,loaner,wallet,offers}.js, src/systems/{adctx,loaner}.js, docs/ADS.md, Android Gradle and the active bridge. Reconfirm the current configuration. At the audit baseline the default build had ads off and the optional build used test ads. TEST_DRIVE_S was 120. The first test drive of each eligible showroom model was free. Preserve points as an independent option and achievement locks.

Start in the stationary showroom after that specific model's free trial has been used. State the exact duration, return conditions and alternatives before consent. Example for an eligible Kestrel, deriving text from actual settings.

> Another 2-minute Kestrel test drive. Your own car stays yours.
>
> Watch one ad  |  Use [actual price] points  |  Back to garage

Keep choices clear, equally readable and easy to dismiss. Hide unavailable options without blocking the showroom. Do not trigger an ad from ordinary Play, Back or test drive taps. No repeated request after a decline. Keep first model trials independent. If the player owns the car, offer normal driving.

Use the existing placement limits as ceilings. The baseline test-drive cap was six completed per local day with zero cooldown. A conservative experiment can impose one completion per session and two per day in addition to existing limits. These are proposed pilot settings, not authorization to replace owner decisions. Do not enable dormant repair or nitro placements or turn on every defined placement. If a voluntary drive is popular, improve vehicle previews and route variety before testing another placement.

### Reward safety and interrupted sessions

1. Require approved configuration, appropriate eligibility and consent, readiness, foreground, writable progress, a safe state and no pending offer or active loan. Review current store, network, age and privacy requirements before any rollout. Do not profile minors. No new data collection by default.
2. Reuse watchForReward, createRewardLedger, createNoAds and createFakeAds. Inspect current behavior before adding state. Reserve one pending offer bound to the placement, model and current day. Prevent double taps across all entry points. Persist only the minimum recovery state. Avoid storing advertising identifiers in progress.
3. Clear active pointers, preserve pause and audio state and stop gameplay time during display. Reward only a valid provider reward event matching the pending offer. A close, impression, tap, timeout or generic success is insufficient. Handle either reward/close order. Restore controls and audio exactly once even on cancellation or error.
4. Persist the earned credit, claim and cap accounting together. Consume the drive credit only after safe spawn. Prevent a throwing grant or failed write from silently counting as delivery. If evidence is incomplete, preserve recoverable state, never show another ad automatically, and expose a clear recovery path. Treat inability to reconcile a confirmed reward after termination as a rollout blocker. Do not promise exactly-once delivery without durable proof.
5. Keep video rewards separate from paid entitlements. Never revoke a legitimate owned car or consume another model's free trial. Revalidate state after backgrounding. Preserve ordinary play on provider outage, no fill, no consent and offline startup.

**Deterministic matrix.** Test unavailable, busy, canceled, no fill, timeout, simultaneous taps, network loss, grant failure, disk full, process death before and after reward, delayed duplicate, resume, midnight, clock reversal and stale offer. Verify first free per model, restart limits, sixth versus seventh completion under original limits and stricter pilot limits separately. Baseline MAX_CLAIMS was 32. Test 31, 32 and 33 valid claims across days and a stale callback for the evicted first ID. Match only a live or recoverable offer. Do not treat absence from bounded history as fresh authorization. Test fake bridge first, then approved test creatives on device.

**Scale only after proof.** Compare an eligible no-ad group against one optional placement. Track available offers, visible offers, intentional starts, verified rewards, successful grants, credits used, return to driving, active play excluding ad time, D1/D7, support complaints, purchases and net revenue per eligible player. Stop on any lost or duplicated reward, blocked gameplay, privacy problem or meaningful degradation in stability or retention. Maintain an approved way to disable the placement without losing pending rewards.

## Measurement and release decisions

Use one small scorecard. Record counts and denominators, cohort dates, version, platform, device tier, coverage and uncertainty. Separate automated, staff and test profiles. Prefer aggregate or local data. No contact scraping, fingerprinting, background surveillance or raw touch history in production. Avoid a new analytics SDK or database for questions a local test can answer.

| Question | Measurement | Important limitation |
|---|---|---|
| Did the creative work? | Two-second views / starts, completions / starts, listing visits / impressions | Compare like placements and definitions |
| Did downloads turn into play? | Installs / listing visits, deliberate first drives / first opens | Include failed opens where observable. Report missing data |
| Did the experience land? | First-session active time, voluntary second attempts / completed first attempts, mission exits / starts | Separate frustration, interruptions and retries after technical failures |
| Did people come back? | Returning players on days 1, 7 and 30 / eligible first-open cohort with that much follow-up | Document calendar convention. Never include immature cohorts |
| Did players create something? | Previews, exports, share attempts and chooser opens per eligible session | A chooser launch is not a post. Unknown completions stay unknown |
| Did rewarded ads add value? | Starts / shown offers, earned / starts, delivered / earned, used / delivered, net revenue / eligible players | A provider completion without delivery is a defect |
| Is acquisition sustainable? | Spend / attributable first drives, spend / attributable D1 returners, net cohort revenue at equal follow-up | Do not substitute cheap views for player value. Mark missing attribution unavailable |

Select one primary outcome per experiment, a meaningful minimum improvement and a tolerated downside before examining results. Compare similar hardware and cohort maturity. Change one variable. Use a stable comparison group only where authorized and privacy-compatible. Do not repeatedly check small samples for a favorable result. Keep the simpler version if evidence is inconclusive and costs are material. Never declare virality from impressions or retention from a scripted playthrough.

## Technical direction and visual quality

Keep Three.js, Capacitor, spatial indexing, adaptive resolution, the existing fixed-step loop and offline-first design while they meet measured needs. Investigate frame time by separating simulation, AI, collisions, scene preparation, tile work, draw submission, GPU work, garbage collection and background jobs. Tag cold start, steady state and warmed-device windows. Look at p95 and worst spans alongside medians. Distinguish frame intervals from JavaScript callback cost.

At 60 FPS a frame has about 16.7 ms, at 30 FPS about 33.3 ms. Do not assign that whole amount independently to multiple subsystems. Profile a fixed route on the same device, tier, camera, seed and build settings before and after. Restore temperatures or alternate run order for valid comparisons. A lower resolution can diagnose graphics cost. A CPU trace is needed for simulation stalls. If callbacks are short while frames stall, investigate compositor, GPU and OS pressure before rewriting AI.

- **Streaming.** Inspect tile queue age, work per frame, camera turns, collision readiness and eviction. Preserve nearby collision before decoration. Defer distant dressing and avoid building everything after resume. Test maximum-speed travel, returning to the same block and a U-turn across a tile boundary.
- **Rendering.** Track calls, triangles, programs, render resolution, textures and expensive shadow casters. Preserve Low ceilings of 130 calls, 120,000 triangles and 48 programs in their defined budget scenarios. Prefer shared geometry, materials, atlases and existing vehicle generators. Target shader warm-up only where a first-use hitch is measured.
- **Memory.** Cycle startup, travel, pursuit, replay export, photo, pause and resume. Compare settled counts for textures, geometry, listeners, workers, blobs and audio nodes. Investigate sustained growth across equivalent cycles. Release owned resources without disposing shared assets still in use.
- **Visual identity.** Test turquoise water, coral accents, sunset orange, yellow and deep purple in day, sunset and night. Preserve silhouette, road contrast, readable brake lights, a visible next corner and touch controls at phone size. Inspect highlights that erase car shape, crowded HUD, low-contrast icons, environment/character mismatch and pause-menu overload. Improve the shared generator once, verify one representative asset and one unrelated control, then batch only approved changes.
- **Visual proof.** Baseline regression passed 57 images yet about 31% of the compared starter vehicle area changed from near to medium detail. Inspect a moving transition before spending time on a still image. Compare a small number of controlled views at actual phone size. A passing image diff is not creative approval.
- **Distribution.** Measure download and installed size, cold launch and offline relaunch. Remove unused build payload only after proving no region or offline feature needs it. Preserve bounded local work. Add backend capacity planning only for enabled services, with timeouts, bounded retries and no network dependency for driving.

## First assignment | Stabilize for Google Play internal testing

Historical baseline 0.58.94, Android 260, c6b4d10a342a3da7d2466829295481b5f00df709. Audit recorded 131 selected test passes and 57 visual comparisons within tolerance. Vehicle continuity was unverified locally. These results do not certify later builds. Apply only unresolved work.

### 1. Protect player data first

- **Save recovery (M).** src/core/save.js:337-357, src/main.js:318-326, src/systems/{session,economy,cloudsave}.js, src/core/cloudsave.js. Startup quality selection overwrote malformed progress and downgraded a simulated future save to v4, discarding fields. Distinguish missing, valid, corrupt, newer and inaccessible saves. Block destructive writes across startup, autosave, backgrounding and restore. Preserve original bytes and one bounded last-known-good copy where safe. Test migrations, oversized input, interrupted writes, profiles, cloud restore and region travel.
- **Storage failure (L).** src/systems/economy.js:83-96, src/core/photo.js:89-138, session and save paths. A non-quota error removed all three test photos without saving. Preserve failure reasons. Evict only on confirmed quota exhaustion, oldest first with bounded retries. Otherwise lose zero photos. Retain dirty state, warn accurately and retry safely without per-frame writes.

### 2. Prove the opening and controls

- **Starter (L).** PR 406 claimed Keyrunner. docs/ACTIVE_WORK.md records its revert after a race proof timeout. Check PR 402, src/core/{wallet,loaner}.js, src/systems/{loaner,storyslice,session}.js, src/game.js and scripts/store-scenes.mjs. Distinguish the Baywood Grand owned starter, Kestrel opening loan and approved coral Keyrunner. Diagnose the race timeout before restoring pending work. Preserve favorites, ownership, legacy paint, free-car locks and one-time refunds. Verify title, first control, loan return, fresh start, race completion and store scenes. Flag conflicts before altering approved loan behavior.
- **Touch (M).** Extend scripts/{sb-opening,touch-test,smoke}.mjs and reuse src/ui/wheel.js and src/core/input.js. Smoke bypasses Play and opening proof uses keyboard GAS. Test clean South Beach launch through Play with real touch events, simultaneous GAS and upper/lower wheel turns both directions, first corner, collision recovery, mission, pause and resume. Track movement, wrong-way inputs, corrections and interruptions. No forced registration, long intro or early offer. Target movement within 30 seconds, preferably 10. Confirm on physical phones before retuning.

### 3. Make performance evidence trustworthy

- **Bench (L).** Run 52042918627 missed engine RPM response in 12/12 trials at 60 Hz and 8/12 at 120 Hz. Inspect scripts/feel-bench.mjs:383-402, its workflow and src/systems/audio.js. Check reset, clocks, thresholds and probe validity. Missing samples cannot establish audible lag. Software runner p95 was 82/83.5 ms with stalls over two seconds. Report separately from hardware results.
- **Devices (M).** Reuse Issue 121 and diagnostic exports. Software emulators start Low and miss hardware High. Qualify low/mid Android and flagship when available. Record model, OS, WebView, build, auto/manual tiers, cold start, touch latency, p50/p95/p99 frames, stalls, simulation/wall time, resolution, memory, CPU/GPU, battery and thermals where available. Drive 20 minutes through traffic, speed, pursuit, explosions and replay. Check interruptions, process restart, offline saves and upgrade. Proposed targets are sustained 30/45 to 60/60 FPS respectively, zero crashes, lost saves or unexplained driving stalls over 250 ms. Mark unavailable hardware checks pending.
- **Pacing (M).** src/core/{loop,qualitybench}.js, src/game.js, src/render/adaptres.js. Nominal 60 draws 60/90/60/72 at 60/90/120/144 Hz by design. Sustained synthetic 15 FPS advances 45 simulation seconds per minute. Compare 30/45/60 pacing only if hardware warrants it. Preserve catch-up protection, adaptive resolution, streaming and Low limits of 130 calls, 120k triangles and 48 programs.

### 4. Fix sharing and measure player behavior

- **Sharing (L).** src/ui/fileout.js:50-68, src/systems/{replay,photomode}.js and Android ClipFilesPlugin.java. A removed cached file caused repeated failures. Invalidate and recopy once on confirmed missing file. Never retry cancellation or open duplicate choosers. Test eviction, cancellation and failure. Distinguish request, export, chooser, cancellation, failure and confirmed outcome. Chooser launch proves no social post. Preserve optional branded offline replay.
- **Measurement (M).** Reuse local diagnostics, voluntary exports and store reports for first drive/action, session length, controls, collisions, mission abandonment, progression, replay, shares, crashes, D1/D7/D30 and eventual conversion. Identify unavailable metrics. No new SDK or collection without approval and accurate disclosure.

### 5. Qualify each store separately

Check README.md, docs/{STORE,PLAY,MAP}.md, public/privacy.html, src/ui/title.js, Android Gradle, merged manifest and android-release workflow. Reconcile blood descriptions with gameplay, stale graphics guidance and originality claims with OSM, Overture, Miami-Dade, skies, assets and third-party licenses. Verify rights, credits, age ratings and screenshots.

Verify current official requirements, signed bundle identity, installation and upgrade, target SDK, applicable 16 KB support, permissions, dependencies, signing safeguards, developer/test features, actual SDK initialization, network behavior and Data Safety. Check build-time Play Games overrides even if the checked-in ID is empty. Validate iOS packaging, current Xcode/SDK, privacy and review separately. Keep Android first.

Points refunds and test ads do not establish billing readiness. Before sales require previewable permanent purchases, server verification, separate offline entitlements, restoration, interrupted transactions, refunds and revocations. Keep disabled for a free launch if unfinished.

## Order of delivery and stopping rules

**Now, on an isolated branch.** Complete the check-first inventory and durable project guidance. Protect progress and photos. Correct benchmark validity and sharing recovery. Verify the starter decision, opening, controls and store claims. Use existing GitHub checks for each changed path. Keep unrelated growth experiments out of the stabilization diff.

**Google Play internal testing.** Prepare an identifiable signed candidate through the authorized release process. Verify package identity, install, clean launch, upgrade, offline resume and safe data handling. State any missing permissions or hardware evidence. Use controlled testing to gather device and human evidence. Do not mark the build approved for public release based on CI.

**Wider testing and public release.** Resolve reproducible crashes, data loss, unusable controls, failed purchases or serious privacy issues. Demonstrate acceptable sustained behavior on the supported device range. Verify actual store requirements and accurate gameplay media. Compare the opening pilot with the existing experience before adopting it. Delay features with unresolved dependencies individually where safe, including ads, paid purchases and cloud saves. Qualify Apple separately. Defer multiplayer, global leaderboards, subscriptions and major map expansion.

**After launch.** Triage crashes and lost progress before growth work. Then address the largest demonstrated drop from view to install, drive, repeat play or return. Keep one owner and one experiment per question. Roll back a harmful change without breaking save compatibility. Stop optimizing a metric when the change stops helping players.

## Final handoff to the owner

For routine work, use the short status format above. For a milestone, provide one consolidated decision with links to the GitHub summary and compact report. Include release and candidate SHA, verified fixes skipped, changes and evidence, tests not run, failures and invalid samples, observed player impact, unresolved hardware and store requirements, rollback path and the single highest-value next action. Confirm where standing guidance was retained. If a job was launched, return the run link and stop. Never imply that queued work passed.

Your standard of success is a game someone can open quickly, control confidently, leave without penalty and remember well enough to describe to a friend. A great result is when the friend asks, “Where in Miami did you do that?” and the player can show them.
