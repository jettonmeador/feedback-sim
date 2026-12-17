# Test plan: The Halden conversation

What we tested before release, how we tested it, and what still needs a person. Last run: December 2026, at the end of milestone 3.

## How to run everything

```bash
npm install                      # Playwright and axe-core
npm run story                    # script and balance check (no browser)
npm test                         # story check, then the full browser suite
npm run serve                    # local server on port 8000
node scripts/check.cjs http://localhost:8000/        # brand kit check on the simulation
node scripts/check.cjs facilitator.html              # brand kit check on the guide
npm run live                     # after a release: compare the live site with this checkout
```

The simulation loads `story.json` with `fetch`, so open it over http, not from a `file://` path.

## 1. The script (`scripts/story-check.cjs`)

No browser needed. It reads `story.json` and fails on any of these:

| Check | What it catches |
| --- | --- |
| Graph | Missing scenes, dead ends, scenes you can't reach, broken `next` rules, ending ids that don't exist |
| Every path | Plays all 6,269 possible paths. Each must reach an ending without looping, and every ending must be reachable |
| Reply length | In each scene the clear reply can't be more than 1.2× the longest other reply. Clear can be the longest in no more than half the scenes, and no style can be longest or shortest in more than 60% of them |
| Meter balance | The all-clear path can't max out a meter. One mistake must cost at least 8 points against the all-clear run. Reports how many paths reach each ending |

Latest result: 6,269 paths. Plan 2.4%, stall 71.4%, breakdown 26.2%. The all-clear run finishes at Trust 83, Clarity 91. No path finishes at 90 or more on both meters. Clear is the longest reply in 3 of 22 scenes.

## 2. In the browser (`scripts/e2e.cjs`)

Playwright with Chromium serves the site and runs at 1280 × 800 (desktop) and 390 × 844 (phone).

| Area | How |
| --- | --- |
| All 3 endings | Plays all-clear, all-vague and all-blunt runs at both sizes and checks the ending title for each |
| Contrast | Every visible text element on the briefing, a scene, a reaction, the ending and the debrief: 4.5:1, or 3:1 for large text |
| Sideways scrolling | None at 390px on any screen |
| axe-core | axe-core's default rule set (WCAG A and AA plus best practices) on every screen above and the facilitator guide. No violations allowed |
| Reflection sheet | Prints each run to PDF in A4 and US Letter. Must be exactly 1 page, and its rows must match the replies chosen |
| Replay from here | Replays from moment 2, checks Trust matches that point in the history, then finishes and checks the debrief counts the right replies and says the run was replayed |
| Keyboard only | A full run with Tab, Enter and Space only: start, 8 replies, debrief, Play again. Checks focus moves to each new moment and the live region reads each of Marcus's lines |
| Room sound | Toggles with the keyboard and reports `aria-pressed` |
| Reduced motion | Meter bars jump without animating. Marcus's expression changes as a short crossfade, with no movement |

Screenshots of every screen at both sizes go to `shots/` with `--shots shots`.

## 3. Brand kit check (`scripts/check.cjs`)

Copied from the brand kit, changed only so it accepts an http URL. Checks contrast, form control borders (3:1), sideways scrolling at 390px, undefined `--tl-*` tokens and raw hex colors in stylesheets. Passes on both pages.

## 4. Checked by eye

- Desktop and phone screenshots of every screen after each change: the crop of Marcus, the card position, the header on a phone, the debrief chart and the facilitator guide.
- The printed sheet as an image (PDF rendered with `pdftoppm`) for all 3 endings.
- The share preview image (`assets/share.png`, made by `tools/make-share.cjs`).
- A fresh-eyes review by a reviewer who hadn't seen the work. They played all 3 endings and read the whole script twice, once as an L&D reviewer and once as a new manager about to have this conversation for real. Their fixes are in `story.json`; the open questions they raised are now in the facilitator guide under “What the script leaves out”.

## 5. Live site

`scripts/live-check.cjs` does this. After each release to `main` it opens https://jettonmeador.github.io/feedback-sim/, plays one full path (mostly clear, with one vague and one blunt reply), prints the reflection sheet to PDF and compares it with the same path played locally: same `story.json`, same replies, same ending and meters, 1 page in A4 and Letter, and the same sheet row for row.

## Still needs a person

These can't be automated well, or need hardware we don't have in the build environment.

| What | Why it matters | Suggested check |
| --- | --- | --- |
| Real screen readers | We test the live region text and focus order in code, but not how they sound | VoiceOver on macOS Safari and iOS, NVDA with Firefox and Chrome on Windows, JAWS with Chrome if your learners use it. Play one full run and the debrief, including Show table |
| Safari and Firefox printing | Only Chromium printing is tested. Safari handles `@page` margins and print backgrounds differently | Print the reflection sheet from Safari (macOS and iOS) and Firefox, on A4 and Letter. Check it fits on 1 page |
| Real phones and tablets | Emulated sizes don't catch notches, the iOS toolbar or slow networks | Play one run on an iPhone and an Android phone. Check the stage crop and that reply buttons are comfortable to tap |
| Zoom and text size | Not tested above 100% zoom | 200% browser zoom and 400% reflow at 1280px; larger text in iOS and Android settings |
| Windows high contrast | Forced colors can hide meter fills and focus rings | Turn on contrast themes in Windows and play one moment |
| Room sound | Audio is generated in the browser, so we only test the toggle | Listen once on laptop speakers and headphones. Check it's quiet and stops when switched off |
| Tone with real learners | The script was reviewed but not piloted | Run it with 3 to 5 new managers and a facilitator. Use the facilitator guide's questions and note where people disagree with the coaching |
| Share previews | Each platform caches and crops differently | Paste the link into Slack, Teams, LinkedIn and an email. Note: the pages are set to `noindex` while this is a sample |
