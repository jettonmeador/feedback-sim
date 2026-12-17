# The Halden conversation

**Tideline Learning Studio · Build 5 · Feedback practice**

A branching conversation for first-time team leads. You sit down with Marcus, a proud, talented senior designer who's stretched thin and has missed two deadlines on a client launch. You pick 1 of 3 replies at each of 8 moments. Marcus reacts, and two meters (Trust and Clarity) move. There are 3 endings: a plan you both own, a polite stall, or Marcus shutting down. The debrief replays your path with a chart, what each reply did and a coaching note for every choice.

From the debrief, learners can **replay from any moment** to try another reply without starting over, and **print a one-page reflection sheet** built from their own path. The sheet is generated in the browser; nothing is saved or sent. The only thing the site remembers is which endings that browser has found.

For workshops, see the [facilitator guide](facilitator.html): a 60-minute running order, discussion questions and what to watch for.

It's a static site with no build step and no dependencies at runtime.

## Run it locally

`story.json` loads with `fetch`, so open the site through a server, not by double-clicking `index.html`:

```bash
npm run serve
```

Then open http://localhost:8000.

## Publish on GitHub Pages

1. Merge to `main`.
2. In the repo on GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, then pick `main` and `/ (root)`.
3. The site appears at `https://<user>.github.io/feedback-sim/`. All paths are relative, so it works from a subfolder. `.nojekyll` is included.

## Edit the script

Everything learners read is in `story.json`. See [STORY-GUIDE.md](STORY-GUIDE.md), then run `npm run story` to check your changes.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page: briefing, conversation, ending, debrief and printable reflection sheet |
| `facilitator.html` | Facilitator guide for running it in a workshop |
| `app.js` | The engine. Reads `story.json`, runs the meters, endings, debrief and room sound |
| `story.json` | The whole script: 22 scenes, 66 replies, 3 endings |
| `STORY-GUIDE.md` | How to edit the script, and how the balance check works |
| `sim.css` | Page styles, built only from the brand tokens |
| `tokens.css`, `components.css`, `CLAUDE.md` | Copied unchanged from the Tideline brand kit |
| `assets/room.png`, `assets/marcus-*.png` | Web-ready art (see below) |
| `assets/source/` | The original illustrations |
| `tools/prepare_art.py` | Rebuilds the web art from the originals |
| `scripts/story-check.cjs` | Checks the script, flags replies whose length gives them away, plays every path and prints the meter balance |
| `scripts/e2e.cjs` | Plays all 3 endings on desktop and phone and checks contrast, axe, keyboard, screen reader announcements, reduced motion, Replay from here, the one-page reflection sheet and the facilitator guide |
| `scripts/check.cjs` | The brand kit's check (one change: it also accepts http URLs) |

## Art

`assets/room.png` is the empty room. Each `assets/marcus-<mood>.png` is Marcus cut out of his own background and placed at the desk on a transparent canvas the same size as the room, so the page stacks the layers and crossfades between moods. To swap a picture, put the new square original in `assets/source/` with the same name and run:

```bash
pip install "rembg[cpu]" pillow
python tools/prepare_art.py
```

## Checks

```bash
npm install
npx playwright install chromium   # if you don't already have it
npm test                          # story check plus end-to-end check
```

## Accessibility

- Everything works with the keyboard alone. Focus moves to the Continue button after each reply and to the moment heading for each new scene.
- A polite live region reads out each new line from Marcus, his expression, and how each meter moved ("Trust down 10, now 40").
- Meter changes are shown with signed numbers (+5, −10), never color alone.
- With reduced motion on, the meters and chart don't animate. Expression changes stay as short fades, as the brand kit allows.
- Room sound is generated in the browser, is off by default and has a toggle button with `aria-pressed`.
