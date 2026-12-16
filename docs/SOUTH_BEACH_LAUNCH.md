# Palmjacked public launch plan (owner approved)

## Scope and order

1. South Beach is the sole player-facing launch region. Retain other maps for future expansion and development checks. Gate launch on streets, intersections, traffic, collision, scenery, first drive and sustained performance. Investigate the v0.57 one-hour soak's 25% retained JS heap growth against the established 10% target. Preserve issue #121 for the actual Android phone.
2. Player economy: three basic free vehicles (sedan, SUV, pickup); earned spendable points and separate lifetime achievement score; measured prices and save migration from the pre-release one-billion-point grant. Preserve legitimately earned progression and existing ownership. Advanced cars, garages, upgrades and customization reuse existing systems. Offer permanent premium collections through voluntary rewarded videos, with meaningful offline points-based gameplay.
3. Shared player fuel reserve: all cars draw the same remaining reserve, so switching or stealing a car does not replenish it. Use a measured consumption rate with a free offline refuel route and emergency fallback; pilot a full reserve around 15–20 minutes of driving. Add ammo reserves, point refills and world pickups; a starter weapon has a small free recovery floor.
4. Expand the existing hidden About testing/reset easter egg into testing controls: unlimited points, fuel, ammunition and health, unlock all vehicles and customization. Preserve normal saves on entry/exit and isolate test progress from normal balances, cloud saves and live ads.
5. Rewarded AdMob: optional refill, repair, nitro, rewards and collection unlocks. No forced ads or interruptions during driving, combat or missions. Consent, test units, cancel/failure handling, atomic reward ledger, no repeat charge for a permanent unlock. No paid server initially; acknowledge client-side tampering risk. All essential gameplay remains free and offline.
6. Google Play Games cloud saves: local-first progress, opt-in platform authentication, durable rewards, cross-device whole-save conflict resolution, restore/reinstall, deletion and stale-backup prevention. Test restricted Android Auto Backup separately. No mandatory login.
7. Complete privacy policy, Data Safety, audience/ads declarations, ratings, map/asset rights, signed Android bundle, installation/upgrade and account-specific Play test requirements. Start internal testing after readiness gates and only then release publicly.
8. Retain Daily Three, missions, medals, personal records, stunts, collections, encounters and native sharing. Defer new regions, multiplayer, global leaderboards, purchases (PR #1), subscriptions, major expansions and paid infrastructure.

## Work ownership

Codex handles game implementation and release decisions. GitHub Actions executes reusable validation and evidence collection; Claude monitors workflows, retries infrastructure failures selectively, reviews concise evidence and hands actionable defects back to Codex. No speculative changes, duplicate testing or automatic publication of investigation branches.

## Phase 1 investigation

The South Beach launch investigation runs two heap snapshots after forced GC during one simulated soak, a road geometry/clearance audit, two distinct 10 km traffic runs and a startup smoke. Heap class shallow size changes are clues; retaining paths must confirm any proposed fix. Preserve source data, and do not treat a passing sample as proof of physical performance.
