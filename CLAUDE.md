# Tideline Learning Studio: standing rules

This repo is the brand kit for Tideline Learning Studio, a small learning design team that makes learning tools for teachers, instructional designers and corporate trainers. The living style guide is `index.html`. These rules apply to this repo **and to every future Tideline project**. Copy this file into new projects, or point to it from their own CLAUDE.md.

## 1. Use the tokens. Always.

- Every page links `tokens.css` (and `components.css` for ready-made parts). Load the fonts with the snippet at the top of `tokens.css`.
- Never write a raw color, font size, spacing value, radius or shadow in project CSS. Use the `--tl-*` variables. Prefer role tokens (`--tl-text`, `--tl-action`, `--tl-border`) over named colors (`--tl-color-teal`).
- The only place hex values live is `tokens.css`. Inline SVG artwork (logo, illustrations) is the one exception.
- If something you need isn't in the tokens, add a token to `tokens.css`, show it in `index.html`, and then use it. Don't invent one-off values.
- Use the existing `tl-` components before building new ones. New components go in `components.css` with a live example and a Copy code button in `index.html`.

## 2. Every page must pass WCAG 2.2 AA

- Text contrast: at least **4.5:1**. Large text (24px+, or 18.66px+ bold) at least **3:1**.
- Borders and icons that identify a control or state: at least **3:1** against what's next to them. Use `--tl-border-control` for input edges, not `--tl-border`.
- **Gold rules:** gold (`#FBBF24`) is never used for text on light backgrounds and never has white text on it. Gold always takes ink text (`--tl-text-on-gold`). Gold on teal is for shapes only (3.28:1), never text.
- Never show meaning with color alone. Quiz states say “Correct” or “Not quite”. Errors start with “Error:”. Callouts have a title word.
- Real, semantic HTML: `<button>` for actions, `<a>` for navigation, radio inputs for answer choices, `<label>` for every field, `aria-current="page"` in navs.
- Keyboard: everything reachable with Tab, with a visible focus ring (the components already have one, so don't remove outlines).
- Tap targets at least 44px tall (`.tl-btn` is 48px, `.tl-btn--sm` is 36px with spacing around it).
- No sideways scrolling at 390px wide. Respect `prefers-reduced-motion` (the motion tokens already do).
- Images need meaningful `alt` text, or `alt=""` if purely decorative.

## 3. Check before you finish

Run the brand check and fix every failure before saying work is done:

```bash
node scripts/check.cjs                     # this repo: index.html + directions/
node scripts/check.cjs path/to/page.html   # any page
node scripts/check.cjs --shots shots/      # also save desktop and phone screenshots
```

It tests every visible text element for AA contrast, form control borders for 3:1, sideways scrolling on a 390px phone, undefined `--tl-*` tokens, and raw hex colors in stylesheets. Needs Playwright (`npm install` here, then `npx playwright install chromium` if no browser is available). Then look at the phone screenshots yourself: the script can't judge layout quality.

## 4. Look and feel: calm and editorial

- Fraunces for headings and quiz questions, Inter for everything else. Sentence case everywhere.
- Warm paper background, white cards with hairline borders, nearly square corners (`--tl-radius-sm`).
- Flat by default. **No drop shadows on cards or buttons.** Shadows (`--tl-shadow-md`/`-lg`) are only for menus, popovers and dialogs.
- **No gradients, no purple or blue tech styling, no emoji as icons.** Use simple inline SVG line icons in `currentColor` if an icon is truly needed.
- Gold is an accent: thin rules, the card top bar, the current nav item, highlights. Teal does the work: actions, links, selection.
- Charts use the `--tl-chart-*` tokens: teal for the main series, ink with a gold marker for the one highlighted series, muted grey for the rest. Label lines directly instead of using a legend. Every chart state needs a one-sentence text summary and a Show table button. Animate line drawing with `--tl-duration-scene`, which drops to 0 for reduced motion. See the Charts section of `index.html`.

## 5. Voice and tone

Follow the Voice and tone section of `index.html`. In short: clear before clever, warm not chummy, respect what people know, praise the thinking. Use “you” and “we”, contractions, digits for numbers, and buttons that start with a verb. Wrong answers get “Not quite” plus a reason, never “Wrong!”. Avoid “simply”, “just”, “easy”, “utilize”, “leverage”, and exclamation marks.

## 6. Illustration

Use the prompt in the Illustration style section of `index.html` for every generated image. Keep the palette and the “Avoid” line exactly as written. Flat, quiet, one clear subject, lots of empty space, a wave or shoreline somewhere, no text in images.

## 7. Files in this repo

| File | What it is |
| --- | --- |
| `tokens.css` | All design tokens. The source of truth. |
| `components.css` | Buttons, cards, quiz choices, callouts, form fields, nav bar. Tokens only. |
| `index.html`, `guide.css`, `guide.js` | The living style guide and its page-only styles and script. |
| `assets/` | Logo lockup, mark and wordmark, standard and reversed, as outlined SVG. |
| `favicon.svg`, `favicon.ico`, `apple-touch-icon.png` | Browser and home-screen icons. |
| `scripts/check.cjs` | The accessibility and token check. |
| `directions/` | Archive of the three early visual directions. Reference only. Don't use in new work or edit to match. |

## 8. Git

Save finished work to `main` unless told otherwise.

---

## This project: The Halden conversation (Build 5)

The rules above are copied unchanged from the brand kit. Project notes:

- The script lives in `story.json`. Edit it there, never in `app.js`. See `STORY-GUIDE.md`.
- Run `npm run story` after script changes and `npm test` before saying work is done.
- `scripts/check.cjs` accepts http URLs here, because the page loads `story.json` with fetch. `npm run serve` first.
- Reply buttons are `<button>`s, not radio inputs: picking a reply is an action that moves the conversation on, not an answer you check afterwards.
- Standing instruction from the project owner: save each finished milestone to `main` without asking. GitHub Pages publishes from `main`, root folder.
