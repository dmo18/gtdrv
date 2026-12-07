# Backlog (not critical, from the owner interview, see docs/FEEL.md)
- Motorcycles (new vehicle class): first two bikes done 2026-12-06 (docs/STATUS.md); a rider, more bikes, tuning still open
- Full tuning (paint, wheels, kits, performance): first pass done 2026-12-06 (docs/STATUS.md "Full tuning"); new wheel shapes, per-car (not per-class) tunes and a better kit look still open
- Photo mode and replay clips: first pass done 2026-12-06 (docs/STATUS.md "Photo mode and replay clips"); camera collision, wheels and walkers in replays, and a camera icon in every HUD state still open
- Feedback log of the last 20 seconds, "send feedback" button
- Guided intro that is also the first-minute highlight reel
- Story cards: a rival crew and a few set pieces
- Causeways and mainland (later)

# Owner report 2026-12-04 (high priority, M2 first task)
- Beach and promenade areas such as Ocean Drive and 7th Street: the wide beach walking area looks like a jungle. Too many trees, random fences and bushes. Hitting a bush or fence stops the car or player, which is bad. Fix: open sand and boardwalk, a few palms in clean rows, no random fences, and small plants (bushes, shrubs, fence rails) must not block movement (no collision, or a soft push through). Prove with pictures and a drive and walk across the area.

# Owner report 2026-12-04: styles must match
- Building types and visual styles must match each other and match real South Beach: Art Deco hotels with pastel colors on Ocean Drive and Collins, mid-rise condos, low shops on Lincoln Road and Washington, marina and causeway areas. No mixed styles on one block (no tall glass tower beside deco hotel in the wrong place, no wrong materials). One consistent palette, sign style, street furniture and lighting per district. M2 task: a style guide per district (docs/DESIGN_SB.md), then make fronts, props, trees and signs follow it; prove with a picture of each district.
- First-person view hides the body but not the wheels (src/render/carinterior.js): check and fix
- a1 Ocean Drive trip time is bimodal (193 to 211 s or 273 to 289 s) and flips with any change to the shared random stream: make the proof steady (own rng stream or traffic-independent measure)
