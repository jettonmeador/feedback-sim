# Editing the script

Everything the learner reads lives in `story.json`: scenes, replies, the numbers, endings and coaching notes. You can change any of it without touching code. After editing, run:

```bash
npm run story
```

It checks every link and mood, makes sure each scene still has one vague, one blunt and one clear reply, plays every possible path, and prints how they end. Fix anything marked FAIL before you publish.

## How the conversation is built

There are 8 moments (listed in `moments`). Most moments have 3 versions of the scene, one per "track":

| Track | Scene ids | What it feels like |
| --- | --- | --- |
| `core-` | `core-name`, `core-side` … | Open, honest conversation |
| `guard-` | `guard-name`, `guard-side` … | Marcus is defensive |
| `fog-` | `fog-name`, `fog-side` … | Nobody has said the hard thing yet |

As a rule of thumb, a clear reply leads to the `core-` version of the next moment, a blunt one to `guard-` and a vague one to `fog-`. Some clear replies only reach `core-` if Trust is high enough, so recovering from a rough start takes more than one good line.

## A scene

```json
"core-side": {
  "moment": 3,
  "narration": "He exhales and looks at the table.",
  "mood": "thoughtful",
  "line": "What Marcus says when the scene opens.",
  "prompt": "What do you say?",
  "choices": [ … three choices … ]
}
```

- `moment`: which of the 8 moments this is (1 to 8).
- `mood`: one of `neutral`, `defensive`, `frustrated`, `thoughtful`, `relieved`, `surprised`.
- Write straight quotes (`"`) and apostrophes (`'`). The page turns them into typographic ones.

## A choice

```json
{
  "style": "clear",
  "text": "What the learner says.",
  "trust": 10, "clarity": 5,
  "reaction": { "mood": "thoughtful", "line": "What Marcus says back." },
  "coach": "The coaching note shown in the debrief.",
  "next": "core-impact"
}
```

- `style`: `vague`, `blunt` or `clear`. The learner never sees this during play. The debrief shows it as Vague, Blunt or Clear and caring. Replies are shuffled every time, so order doesn't matter.
- `trust`, `clarity`: how much each meter moves. Meters run from 0 to 100. A clear reply can cost Trust (a negative number) where naming a hard fact stings. Say so in its coaching note.
- Length gives replies away. `npm run story` fails if the clear reply is much longer than the others, or if one style is the longest or shortest in most scenes. Write some clear replies short and plain, some vague ones warm and long, and some blunt ones reasonable-sounding.
- `next`: the next scene id, or `"END"` to finish and pick an ending. It can also depend on the meters:

```json
"next": [
  { "if": { "trustAtLeast": 40 }, "goto": "core-impact" },
  { "goto": "guard-impact" }
]
```

The first rule that matches wins. Conditions are `trustBelow`, `trustAtLeast`, `clarityBelow` and `clarityAtLeast`, and you can combine them in one `if`. `"goto": "ending:plan"` jumps straight to an ending.

## Balance

`npm run story` also prints a balance report: where a perfect run finishes, how much a single blunt or vague reply costs, and which endings each number of clear replies tends to reach. A perfect run shouldn't hit 100, and one mistake should still show at the end. Check the report after changing any numbers.

## Endings

`endingRules` decides the ending when a path reaches `"END"`, top rule first:

```json
{ "if": { "trustBelow": 35 }, "ending": "breakdown" },
{ "if": { "trustAtLeast": 60, "clarityAtLeast": 65 }, "ending": "plan" },
{ "ending": "stall" }
```

`earlyEnding` ends the conversation at once if Trust ever falls below 15: Marcus shuts down. Each ending in `endings` has a title, mood, Marcus's last line, an epilogue ("two weeks later") and a takeaway for the debrief. `"leaves": true` makes Marcus fade out of the room.

## Art

`art.moods` maps each mood to its picture and a one-line description. Screen readers hear the description when his expression changes, and sighted learners see it in the card after each reply. To change the art, see `tools/prepare_art.py`.
