# The Halden conversation

**Tideline Learning Studio · Build 5 · Feedback practice**

A branching conversation for new team leads. You give hard feedback to Marcus, a respected senior designer who missed two deadlines on a client launch. Pick 1 of 3 replies at each of 8 moments, watch Trust and Clarity move, reach 1 of 3 endings, then read a debrief with a coaching note for every choice. You can replay from any moment and print a one-page reflection sheet. Nothing is saved or sent.

- **Play it:** https://jettonmeador.github.io/feedback-sim/
- **Facilitator guide:** https://jettonmeador.github.io/feedback-sim/facilitator.html

![The first moment: Marcus at his desk, his opening line, three replies to choose from, and the Trust and Clarity meters](docs/screenshot.png)

## Work on it

```bash
npm install
npm run serve      # http://localhost:8000 (story.json loads with fetch, so use a server)
npm test           # script and balance check, then the browser suite
```

- The whole script is in `story.json`. See [STORY-GUIDE.md](STORY-GUIDE.md).
- What's tested, how, and what still needs a person: [TEST-PLAN.md](TEST-PLAN.md).
- Brand and accessibility rules: [CLAUDE.md](CLAUDE.md). `tokens.css` and `components.css` come unchanged from the Tideline brand kit.
- Art: `tools/prepare_art.py` rebuilds the web images from `assets/source/`. `tools/make-share.cjs` rebuilds the share preview.
- GitHub Pages publishes from `main`, root folder. The pages are set to `noindex` while this is a sample. Remove the `robots` meta tag from both pages to let search engines in.
