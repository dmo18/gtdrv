# Legal notices

Drafted 2027-01-01 at D's request ("add all the legalese"). This is a draft
by an AI assistant, not legal advice. D reads the wording before it goes
live; a lawyer should check the list at the bottom before the public launch.

## Where the text lives
| Place | File | What |
|---|---|---|
| Repository | `LICENSE` | All rights reserved, not open source, third-party material excepted |
| Repository | `THIRD-PARTY-NOTICES.md` | Others' material and licenses (summary of `docs/ASSET_LICENSES.md`) |
| Website and app | `public/terms.html` | Terms of use: license to play, fiction, brands, safety, photosensitivity, points, reward videos, no warranty, liability |
| Website and app | `public/credits.html` | Player-facing credits, with the MIT text for three.js |
| Website and app | `public/privacy.html` | Privacy policy (existing; also entered in Play Console) |
| Game | About (`src/ui/title.js` `COPYRIGHT_LINE`, `LEGAL_LINES`) | Short notices and links to the three pages |

Nothing is shown before play: no screen to accept, so the first drive stays fast.

## Rules
- The three public pages, About, the Play Data safety answers and the store
  description must say the same thing. When ads, cloud saves or purchases
  are switched on, update privacy.html first, then terms.html sections 9 to 11.
- No registered trademark symbol and no claim of registration until D confirms one.
- "All rights reserved" never covers third-party material. A new third-party
  asset gets a row in `docs/ASSET_LICENSES.md`, `THIRD-PARTY-NOTICES.md` and `public/credits.html`.
- No em or en dashes in the pages (`test/pwa.test.js`); no email address in About (`scripts/menu-test.mjs`).
- Update the copyright year range each January (`COPYRIGHT_LINE`, the pages, `LICENSE`).
- Tests: `test/about.test.js` (legal notices), `test/pwa.test.js`.

## For a lawyer before the public launch
1. Governing law and venue (terms section 16 names no state yet), and whether to add arbitration and a class action waiver.
2. The liability cap and warranty disclaimer for the countries the game is sold in (EU and UK consumer law).
3. Use of real Miami Beach street names, building outlines and recognizable building fronts with invented names.
4. Trademark clearance and registration for "Palmjacked" and the logo.
5. Age: 13 and over, with reward ads (COPPA, and the under-18 ad rules in the ad settings).
6. The repository `LICENSE` wording for a public but proprietary repository.
7. The company's legal name, state and postal address as they should appear.
