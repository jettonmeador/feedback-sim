/* =====================================================================
   Feedback practice: The Halden conversation
   ---------------------------------------------------------------------
   The engine. Everything the learner reads (scenes, replies, numbers,
   endings, coaching notes) comes from story.json, so designers can edit
   the script without touching this file. See STORY-GUIDE.md.
   ===================================================================== */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const STORE_KEY = 'tideline.halden.endings';

  let story = null;
  const state = { meters: {}, sceneId: null, history: [], pending: null, ending: null, replayedFrom: null };
  const moodLayers = {};

  /* ---------- Small helpers ---------- */
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(k => { if (k != null) n.append(k.nodeType ? k : document.createTextNode(k)); });
    return n;
  }
  // Straight quotes and apostrophes in the script become typographic ones on screen.
  const pretty = s => String(s || '')
    .replace(/(^|[\s(\[—-])"/g, '$1\u201C').replace(/"/g, '\u201D')
    .replace(/'/g, '\u2019');
  const quote = s => '\u201C' + pretty(s) + '\u201D';
  const clamp = v => Math.max(0, Math.min(100, v));
  const signed = n => (n > 0 ? '+' + n : n < 0 ? '\u2212' + Math.abs(n) : '0');
  const shuffle = arr => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const meterKeys = () => Object.keys(story.meters);
  // When a meter is already at 0 or 100, say so instead of showing a bare 0
  const capped = (h, k) => h.intended && h.intended[k] !== h.deltas[k]
    ? (h.after[k] === 0 ? 'already at 0' : 'already at 100') : '';
  const momentCount = () => story.moments.length;

  function test(cond) {
    if (!cond) return true;
    return Object.entries(cond).every(([key, value]) => {
      const m = key.match(/^(.*)(Below|AtLeast)$/);
      if (!m || !(m[1] in state.meters)) { console.warn('Unknown condition in story.json:', key); return false; }
      return m[2] === 'Below' ? state.meters[m[1]] < value : state.meters[m[1]] >= value;
    });
  }
  function resolveNext(next) {
    if (typeof next === 'string') return next;
    if (Array.isArray(next)) { for (const rule of next) if (test(rule.if)) return rule.goto; }
    return null;
  }
  function pickEnding() {
    for (const rule of story.endingRules) if (test(rule.if)) return rule.ending;
    return Object.keys(story.endings)[0];
  }

  let announceTimer = 0;
  function announce(text) {
    const box = $('announcer');
    clearTimeout(announceTimer);
    box.textContent = '';
    // A short pause lets a focus change be read first, then the update.
    announceTimer = setTimeout(() => { box.textContent = text; }, 150);
  }

  function readFound() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch (e) { return []; }
  }
  function saveFound(key) {
    const found = readFound();
    if (!found.includes(key)) found.push(key);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(found)); } catch (e) { /* private mode */ }
    return found;
  }

  /* ---------- Stage ---------- */
  function buildStage() {
    const stage = $('stage');
    $('room').src = story.art.room;
    $('room').addEventListener('error', () => placeholder(story.art.room, 'The meeting room'), { once: true });
    for (const [mood, info] of Object.entries(story.art.moods)) {
      const img = el('img', { class: 'sim-stage__layer sim-stage__marcus', src: info.src, alt: '', width: 1600, height: 900, decoding: 'async', 'data-mood': mood });
      img.addEventListener('error', () => placeholder(info.src, `Marcus, ${mood}`), { once: true });
      stage.append(img);
      moodLayers[mood] = img;
    }
  }
  function placeholder(src, label) {
    const stage = $('stage');
    let box = stage.querySelector('.sim-stage__placeholder');
    if (!box) { box = el('div', { class: 'sim-stage__placeholder' }); stage.append(box); }
    box.textContent = `Image missing: ${label} (${src})`;
  }
  function setMood(mood, opts = {}) {
    Object.entries(moodLayers).forEach(([m, img]) => {
      img.classList.toggle('is-leaving', !!opts.leaving);
      img.classList.toggle('is-active', m === mood);
    });
    $('stage').setAttribute('aria-label', mood ? story.art.moods[mood].describe : story.art.roomAlt);
  }
  function preloadArt() {
    const srcs = [story.art.room, ...Object.values(story.art.moods).map(m => m.src)];
    return Promise.all(srcs.map(src => new Promise(done => {
      const i = new Image(); i.onload = i.onerror = done; i.src = src;
    })));
  }

  /* ---------- Meters ---------- */
  function buildMeters() {
    const wrap = $('meters');
    wrap.textContent = '';
    for (const key of meterKeys()) {
      const m = story.meters[key];
      wrap.append(el('div', { class: `sim-meter sim-meter--${key}`, id: `meter-${key}` },
        el('div', { class: 'sim-meter__head' },
          el('span', { class: 'sim-meter__label', id: `meter-${key}-label`, text: m.label }),
          el('span', { class: 'sim-meter__delta', 'aria-hidden': 'true' }),
          el('span', { class: 'sim-meter__value', 'aria-hidden': 'true' })),
        el('div', { class: 'sim-meter__track', role: 'meter', 'aria-labelledby': `meter-${key}-label`, 'aria-valuemin': 0, 'aria-valuemax': 100 },
          el('span', { class: 'sim-meter__fill' }))));
    }
  }
  function drawMeters(deltas) {
    for (const key of meterKeys()) {
      const v = state.meters[key];
      const box = $(`meter-${key}`);
      box.querySelector('.sim-meter__value').textContent = v;
      const track = box.querySelector('.sim-meter__track');
      track.setAttribute('aria-valuenow', v);
      track.setAttribute('aria-valuetext', `${v} out of 100`);
      box.querySelector('.sim-meter__fill').style.setProperty('--value', v / 100);
      const chip = box.querySelector('.sim-meter__delta');
      chip.className = 'sim-meter__delta';
      if (deltas) {
        const d = deltas[key];
        chip.textContent = signed(d);
        chip.classList.add(d > 0 ? 'is-up' : d < 0 ? 'is-down' : 'is-flat');
        requestAnimationFrame(() => requestAnimationFrame(() => chip.classList.add('is-visible')));
      } else {
        chip.textContent = '';
      }
    }
  }
  function describeDeltas(deltas) {
    return meterKeys().map(key => {
      const d = deltas[key], label = story.meters[key].label;
      const dir = d > 0 ? `up ${d}` : d < 0 ? `down ${Math.abs(d)}` : 'unchanged';
      return `${label} ${dir}, now ${state.meters[key]}.`;
    }).join(' ');
  }

  /* ---------- Screens ---------- */
  function show(screen) {
    const playing = screen !== 'debrief';
    $('play').hidden = !playing;
    $('debrief').hidden = playing;
    $('intro-card').hidden = screen !== 'intro';
    $('intro').hidden = screen !== 'intro';
    $('status').hidden = screen === 'intro';
    $('dialogue').hidden = screen === 'intro';
    $('panel').hidden = screen === 'intro';
    $('restart').hidden = screen === 'intro';
  }

  function renderIntro() {
    const meta = story.meta;
    document.title = `${meta.title} · ${meta.kicker} · Tideline Learning Studio`;
    $('intro-kicker').textContent = `${meta.build} · ${meta.kicker}`;
    $('title').textContent = meta.title;
    $('intro-summary').textContent = pretty(meta.summary);
    $('goal').textContent = pretty(meta.goal);
    const dl = $('briefing');
    dl.textContent = '';
    story.briefing.forEach(b => dl.append(el('div', { class: 'sim-brief__item' }, el('dt', { text: b.label }), el('dd', { text: pretty(b.text) }))));
    const key = $('meter-key');
    key.textContent = '';
    meterKeys().forEach(k => key.append(el('div', {}, el('dt', { text: story.meters[k].label }), el('dd', { text: pretty(story.meters[k].description) }))));
    $('speaker').textContent = story.characterName;
  }

  function showIntro() {
    show('intro');
    setMood(null);
    window.scrollTo(0, 0);
    $('title').setAttribute('tabindex', '-1');
    $('title').focus({ preventScroll: true });
  }

  function startGame() {
    state.meters = {};
    meterKeys().forEach(k => { state.meters[k] = story.meters[k].start; });
    state.history = [];
    state.pending = null;
    state.ending = null;
    state.replayedFrom = null;
    buildMeters();
    drawMeters(null);
    show('play');
    goScene(story.start);
  }

  // Go back to a moment from the debrief, keeping the replies before it.
  function replayFrom(index) {
    const step = state.history[index];
    if (!step) return;
    const before = index ? state.history[index - 1].after : null;
    meterKeys().forEach(k => { state.meters[k] = before ? before[k] : story.meters[k].start; });
    state.history = state.history.slice(0, index);
    state.pending = null;
    state.ending = null;
    state.replayedFrom = index + 1;
    buildMeters();
    drawMeters(null);
    show('play');
    goScene(step.sceneId);
  }

  function setCard(narration, line) {
    $('narration').textContent = pretty(narration || '');
    $('narration').hidden = !narration;
    const l = $('line');
    l.textContent = quote(line);
    l.classList.remove('is-fresh');
    void l.offsetWidth; // restart the fade
    l.classList.add('is-fresh');
  }

  function setMoment(step, name) {
    $('moment-step').textContent = step;
    $('moment-name').textContent = name;
  }

  function goScene(id) {
    const scene = story.scenes[id];
    if (!scene) { console.error('Missing scene in story.json:', id); return; }
    state.sceneId = id;
    setMoment(`Moment ${scene.moment} of ${momentCount()}`, story.moments[scene.moment - 1] || '');
    setMood(scene.mood);
    setCard(scene.narration, scene.line);
    drawMeters(null);

    $('prompt').textContent = pretty(scene.prompt || 'What do you say?');
    const list = $('replies');
    list.textContent = '';
    shuffle(scene.choices.map((c, i) => ({ c, i }))).forEach(({ c, i }, n) => {
      const btn = el('button', { type: 'button', class: 'sim-reply', 'data-choice': i },
        el('span', { class: 'sim-reply__letter', 'aria-hidden': 'true', text: 'ABC'[n] }),
        el('span', { class: 'sim-reply__text', text: pretty(c.text) }));
      btn.addEventListener('click', () => choose(i));
      list.append(el('li', {}, btn));
    });
    $('choose').hidden = false;
    $('after').hidden = true;
    $('ending').hidden = true;

    $('moment').focus();
    announce(`${pretty(scene.narration || '')} ${story.characterName} says: ${pretty(scene.line)}`);
  }

  function choose(index) {
    const scene = story.scenes[state.sceneId];
    const choice = scene.choices[index];
    const deltas = {}, intended = {};
    for (const key of meterKeys()) {
      intended[key] = choice[key] || 0;
      const before = state.meters[key];
      state.meters[key] = clamp(before + (choice[key] || 0));
      deltas[key] = state.meters[key] - before;
    }
    state.history.push({
      sceneId: state.sceneId, moment: scene.moment, line: scene.line,
      choice, deltas, intended, after: { ...state.meters },
      clear: scene.choices.find(c => c.style === 'clear')
    });

    // Where this reply leads
    let ending = null, next = null;
    if (story.earlyEnding && test(story.earlyEnding.if)) ending = story.earlyEnding.ending;
    else {
      next = resolveNext(choice.next);
      if (next === 'END') ending = pickEnding();
      else if (next && next.startsWith('ending:')) ending = next.slice(7);
    }
    state.pending = ending ? { ending } : { scene: next };

    const reaction = choice.reaction || {};
    setMood(reaction.mood || scene.mood);
    const moodInfo = story.art.moods[reaction.mood] || {};
    setCard(moodInfo.describe, reaction.line);
    drawMeters(deltas);

    $('said').textContent = quote(choice.text);
    $('choose').hidden = true;
    $('after').hidden = false;
    $('continue').textContent = ending ? 'See how it ends' : 'Continue';
    $('continue').focus();
    announce(`${pretty(moodInfo.describe || '')} ${story.characterName}: ${pretty(reaction.line)} ${describeDeltas(deltas)}`);
  }

  function onContinue() {
    const p = state.pending;
    if (!p) return;
    if (p.ending) showEnding(p.ending);
    else goScene(p.scene);
  }

  let leaveTimer = 0;
  function showEnding(key) {
    const end = story.endings[key];
    state.ending = key;
    saveFound(key);
    setMoment('The conversation is over', 'How it turned out');
    setMood(end.mood);
    setCard(end.narration, end.line);
    drawMeters(null);
    $('choose').hidden = true;
    $('after').hidden = true;
    $('ending').hidden = false;
    $('ending-title').textContent = pretty(end.title);
    $('ending-epilogue').textContent = pretty(end.epilogue);
    clearTimeout(leaveTimer);
    if (end.leaves) {
      leaveTimer = setTimeout(() => setMood(null, { leaving: true }), reduceMotion.matches ? 600 : 2200);
    }
    $('moment').focus();
    announce(`${pretty(end.narration)} ${story.characterName}: ${pretty(end.line)} ${end.leaves ? 'He leaves the room.' : ''} ${pretty(end.title)}. ${pretty(end.epilogue)}`);
  }

  /* ---------- Debrief ---------- */
  function showDebrief() {
    clearTimeout(leaveTimer);
    const end = story.endings[state.ending];
    show('debrief');
    window.scrollTo(0, 0);

    $('debrief-title').textContent = pretty(end.title);
    $('debrief-takeaway').textContent = pretty(end.takeaway);

    const found = readFound();
    const clearCount = state.history.filter(h => h.choice.style === 'clear').length;
    const stats = $('stats');
    stats.textContent = '';
    const stat = (label, value, of) => stats.append(el('div', { class: 'tl-card sim-stat' },
      el('dt', { text: label }), el('dd', {}, String(value), of ? el('span', { class: 'sim-stat__of', text: ` ${of}` }) : null)));
    meterKeys().forEach(k => stat(`Final ${story.meters[k].label.toLowerCase()}`, state.meters[k], 'of 100'));
    stat(`${story.styles.clear.label} replies`, clearCount, `of ${state.history.length}`);
    stat('Endings found', found.length, `of ${Object.keys(story.endings).length}`);

    const note = $('replay-note');
    note.hidden = !state.replayedFrom;
    note.textContent = state.replayedFrom
      ? `You replayed this conversation from reply ${state.replayedFrom}. Replies 1 to ${state.replayedFrom - 1} are from your earlier run.`
      : '';
    if (state.replayedFrom === 1) note.textContent = 'You replayed this conversation from the first reply.';

    drawChart();
    buildTable();
    buildSheet(end, clearCount);
    buildTimeline();
    buildEndings(found);

    $('debrief-head').focus({ preventScroll: true });
    announce(`Debrief. ${pretty(end.title)}. ${pretty(end.takeaway)}`);
  }

  function series() {
    const keys = meterKeys();
    const start = {}; keys.forEach(k => { start[k] = story.meters[k].start; });
    return [start, ...state.history.map(h => h.after)];
  }

  function chartSummary() {
    const pts = series(), last = pts[pts.length - 1];
    const keys = meterKeys();
    const parts = keys.map(k => `${story.meters[k].label} went from ${pts[0][k]} to ${last[k]}`);
    let text = `${parts.join(', and ')}, over ${state.history.length} replies.`;
    const first = keys[0];
    let worst = null;
    state.history.forEach(h => { if (h.deltas[first] < 0 && (!worst || h.deltas[first] < worst.deltas[first])) worst = h; });
    if (worst) text += ` The biggest drop in ${story.meters[first].label.toLowerCase()} was ${Math.abs(worst.deltas[first])} points, at moment ${state.history.indexOf(worst) + 1} (${story.moments[worst.moment - 1]}), after a ${story.styles[worst.choice.style].label.toLowerCase()} reply.`;
    else text += ` ${story.meters[first].label} never dropped.`;
    return text;
  }

  function drawChart() {
    const box = $('chart');
    box.textContent = '';
    const pts = series();
    const keys = meterKeys();
    const W = Math.max(300, box.clientWidth || 640);
    const narrow = W < 560;
    const H = narrow ? 220 : 260;
    const pad = { l: 34, r: narrow ? 74 : 92, t: 14, b: 30 };
    const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
    const x = i => pad.l + (pts.length > 1 ? (i / (pts.length - 1)) * iw : 0);
    const y = v => pad.t + ih - (v / 100) * ih;
    const NS = 'http://www.w3.org/2000/svg';
    const s = (tag, attrs, text) => {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      if (text != null) n.textContent = text;
      return n;
    };
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true', focusable: 'false' });
    [0, 25, 50, 75, 100].forEach(v => {
      svg.append(s('line', { class: v === 0 ? 'sim-chart__baseline' : 'sim-chart__grid', x1: pad.l, x2: pad.l + iw, y1: y(v), y2: y(v) }));
      svg.append(s('text', { class: 'sim-chart__axis', x: pad.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, v));
    });
    pts.forEach((_, i) => {
      if (narrow && i % 2 && i !== pts.length - 1) return;
      svg.append(s('text', { class: 'sim-chart__axis', x: x(i), y: H - 8, 'text-anchor': 'middle' }, i === 0 ? 'Start' : i));
    });
    // Direct labels at the line ends, nudged apart if they would overlap
    const ends = keys.map(k => ({ k, y: y(pts[pts.length - 1][k]) }));
    if (ends.length === 2 && Math.abs(ends[0].y - ends[1].y) < 18) {
      const mid = (ends[0].y + ends[1].y) / 2, up = ends[0].y <= ends[1].y ? 0 : 1;
      ends[up].y = mid - 9; ends[1 - up].y = mid + 9;
    }
    keys.forEach((k, idx) => {
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ');
      const path = s('path', { class: `sim-chart__line sim-chart__line--${k}`, d });
      svg.append(path);
      pts.forEach((p, i) => svg.append(s('circle', { class: `sim-chart__dot--${k}`, cx: x(i), cy: y(p[k]), r: k === keys[1] ? 4.5 : 3.5 })));
      svg.append(s('text', { class: `sim-chart__label sim-chart__label--${k}`, x: x(pts.length - 1) + 10, y: ends[idx].y + 5 }, `${story.meters[k].label} ${pts[pts.length - 1][k]}`));
      // Draw the line in, unless the learner prefers less motion
      if (!reduceMotion.matches) {
        requestAnimationFrame(() => {
          const len = path.getTotalLength();
          path.style.strokeDasharray = len;
          path.style.strokeDashoffset = len;
          path.getBoundingClientRect();
          path.classList.add('is-drawing');
          path.style.strokeDashoffset = 0;
        });
      }
    });
    box.append(svg);
    $('chart-summary').textContent = chartSummary();
  }

  function buildTable() {
    const keys = meterKeys();
    const pts = series();
    const table = el('table', { class: 'sim-table' },
      el('caption', { class: 'sr-only', text: 'Meter values after each reply' }),
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col', text: 'Moment' }),
        el('th', { scope: 'col', text: 'Your reply' }),
        keys.map(k => el('th', { scope: 'col', class: 'num', text: story.meters[k].label })))),
      el('tbody', {},
        el('tr', {}, el('th', { scope: 'row', text: 'Start' }), el('td', { text: '' }), keys.map(k => el('td', { class: 'num', text: pts[0][k] }))),
        state.history.map((h, i) => el('tr', {},
          el('th', { scope: 'row', text: `${i + 1}. ${story.moments[h.moment - 1]}` }),
          el('td', { text: story.styles[h.choice.style].label }),
          keys.map(k => el('td', { class: 'num', text: `${h.after[k]} (${capped(h, k) ? `at ${h.after[k]}` : signed(h.deltas[k])})` }))))));
    $('chart-table').textContent = '';
    $('chart-table').append(table);
    $('chart-table').hidden = true;
    $('table-toggle').setAttribute('aria-expanded', 'false');
    $('table-toggle').textContent = 'Show table';
  }

  function buildTimeline() {
    const list = $('timeline');
    list.textContent = '';
    state.history.forEach(h => {
      const style = story.styles[h.choice.style];
      const effects = el('ul', { class: 'sim-step__effects', 'aria-label': 'Effect on the meters' },
        meterKeys().map(k => {
          const d = h.deltas[k];
          return el('li', { class: `sim-step__effect ${d > 0 ? 'is-up' : d < 0 ? 'is-down' : 'is-flat'}` },
            `${story.meters[k].label} ${signed(d)}${capped(h, k) ? ` (${capped(h, k)})` : ''}`,
            el('span', { class: 'sr-only', text: d > 0 ? ' (up)' : d < 0 ? ' (down)' : ' (no change)' }));
        }));
      const body = el('div', { class: 'tl-card sim-step__body' },
        el('div', { class: 'sim-step__top' },
          el('h3', { class: 'sim-step__moment', text: story.moments[h.moment - 1] }),
          el('span', { class: `sim-style sim-style--${h.choice.style}`, text: style.label })),
        el('div', { class: 'sim-step__quote' },
          el('span', { class: 'sim-step__who', text: `${story.characterName} said` }),
          el('p', { text: quote(h.line) })),
        el('div', { class: 'sim-step__quote' },
          el('span', { class: 'sim-step__who', text: 'You said' }),
          el('p', { text: quote(h.choice.text) })),
        effects,
        el('div', { class: 'tl-callout' },
          el('span', { class: 'tl-callout__title', text: 'Coaching note' }),
          el('p', { text: pretty(h.choice.coach) })),
        h.choice.style !== 'clear' && h.clear
          ? el('p', { class: 'sim-step__alt' }, el('strong', { text: `A ${story.styles.clear.label.toLowerCase()} option` }), quote(h.clear.text))
          : null);
      const i = state.history.indexOf(h);
      const replay = el('button', { type: 'button', class: 'tl-btn tl-btn--sm tl-btn--secondary sim-step__replay',
        'aria-label': `Replay from here, moment ${i + 1}: ${story.moments[h.moment - 1]}` }, 'Replay from here');
      replay.addEventListener('click', () => replayFrom(i));
      body.append(replay);
      list.append(el('li', { class: 'sim-step' }, body));
    });
  }

  function buildEndings(found) {
    const list = $('endings');
    list.textContent = '';
    Object.entries(story.endings).forEach(([key, e]) => {
      const isFound = found.includes(key);
      const now = key === state.ending;
      list.append(el('li', { class: isFound ? 'is-found' : '' },
        el('span', { class: 'sim-endings__title', text: isFound ? pretty(e.title) : 'Not found yet' }),
        el('span', { class: 'sim-endings__state', text: now ? 'Reached this time' : isFound ? 'Found before' : 'Try a different approach to find it' })));
    });
  }

  /* ---------- Reflection sheet (printed only, built from this run, never saved or sent) ---------- */
  function buildSheet(end, clearCount) {
    const sheet = $('sheet');
    sheet.textContent = '';
    const keys = meterKeys();
    const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    const sum = h => keys.reduce((a, k) => a + h.deltas[k], 0);
    // The two replies that cost the most, or the stings if every reply was clear
    let review = state.history.filter(h => h.choice.style !== 'clear').sort((a, b) => sum(a) - sum(b)).slice(0, 2);
    if (!review.length) review = state.history.filter(h => h.deltas[keys[0]] < 0).slice(0, 2);
    const lines = n => el('div', { class: 'sim-sheet__lines' }, Array.from({ length: n }, () => el('span')));

    sheet.append(...[
      el('header', { class: 'sim-sheet__head' },
        el('img', { src: 'assets/logo-lockup.svg', alt: 'Tideline Learning Studio', width: 105, height: 32 }),
        el('div', {},
          el('p', { class: 'tl-label', text: 'Reflection sheet' }),
          el('h2', { class: 'sim-sheet__title', text: story.meta.title }))),
      el('p', { class: 'sim-sheet__meta' }, `Name: `, el('span', { class: 'sim-sheet__blank' }), `   Date: ${date}`),
      el('div', { class: 'sim-sheet__summary' },
        el('p', {}, el('strong', { text: 'Ending: ' }), pretty(end.title)),
        el('p', {}, keys.map(k => `${story.meters[k].label} ${state.meters[k]}`).join(' · ') + ` · ${story.styles.clear.label} replies: ${clearCount} of ${state.history.length}`)),
      el('table', { class: 'sim-sheet__table' },
        el('thead', {}, el('tr', {},
          el('th', { text: '#' }), el('th', { text: 'Moment' }), el('th', { text: 'Your reply' }),
          keys.map(k => el('th', { class: 'num', text: story.meters[k].label })))),
        el('tbody', {}, state.history.map((h, i) => el('tr', {},
          el('td', { text: i + 1 }), el('td', { text: story.moments[h.moment - 1] }),
          el('td', { text: story.styles[h.choice.style].label }),
          keys.map(k => el('td', { class: 'num', text: capped(h, k) ? `0 (at ${h.after[k]})` : signed(h.deltas[k]) })))))),
      el('h3', { class: 'sim-sheet__h', text: review.length ? 'Worth a second look' : 'Your path' }),
      review.map(h => el('div', { class: 'sim-sheet__review' },
        el('p', {}, el('strong', { text: `${story.moments[h.moment - 1]}. ` }), `You said ${quote(h.choice.text)}`),
        el('p', { text: pretty(h.choice.coach) }))),
      el('h3', { class: 'sim-sheet__h', text: 'Reflect' }),
      el('p', { class: 'sim-sheet__q', text: '1. Which moment changed the direction of the conversation? What did you notice in Marcus?' }), lines(2),
      el('p', { class: 'sim-sheet__q', text: '2. Write the sentence you would use to name a hard issue with someone on your own team.' }), lines(2),
      el('p', { class: 'sim-sheet__q', text: '3. One thing I will do in my next hard conversation:' }), lines(2),
      el('p', { class: 'sim-sheet__foot', text: `${story.meta.build} · ${story.meta.kicker} · Built from your choices in this browser. Nothing was saved or sent.` })].flat());
  }

  function printSheet() {
    document.body.classList.add('is-printing-sheet');
    const done = () => { document.body.classList.remove('is-printing-sheet'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 1000); // some browsers return from print() without firing afterprint
  }

  /* ---------- Room sound (Web Audio, generated, no file needed) ---------- */
  const ambience = {
    ctx: null, gain: null, on: false,
    build() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      const ctx = new AC();
      // Brown noise: the low, even hush of a ventilated room
      const len = ctx.sampleRate * 4;
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = buf.getChannelData(ch);
        let last = 0;
        for (let i = 0; i < len; i++) {
          last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
          data[i] = last * 3.2;
        }
      }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.4;
      const swell = ctx.createGain(); swell.gain.value = 1;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06;
      const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 0.18;
      lfo.connect(lfoAmt).connect(swell.gain);
      const gain = ctx.createGain(); gain.gain.value = 0;
      src.connect(lp).connect(swell).connect(gain).connect(ctx.destination);
      src.start(); lfo.start();
      this.ctx = ctx; this.gain = gain;
      return true;
    },
    toggle() {
      if (!this.ctx && !this.build()) return false;
      this.on = !this.on;
      if (this.on) this.ctx.resume();
      const t = this.ctx.currentTime;
      this.gain.gain.cancelScheduledValues(t);
      this.gain.gain.setValueAtTime(this.gain.gain.value, t);
      this.gain.gain.linearRampToValueAtTime(this.on ? 0.22 : 0, t + 1.2);
      if (!this.on) setTimeout(() => { if (!this.on) this.ctx.suspend(); }, 1400);
      return true;
    }
  };

  function onSound() {
    if (!ambience.toggle()) return;
    $('sound').setAttribute('aria-pressed', String(ambience.on));
    $('sound-state').textContent = ambience.on ? 'On' : 'Off';
  }

  /* ---------- Start up ---------- */
  function wire() {
    $('start').addEventListener('click', startGame);
    $('continue').addEventListener('click', onContinue);
    $('to-debrief').addEventListener('click', showDebrief);
    $('again').addEventListener('click', startGame);
    $('to-intro').addEventListener('click', showIntro);
    $('restart').addEventListener('click', showIntro);
    $('sound').addEventListener('click', onSound);
    $('print-sheet').addEventListener('click', printSheet);
    $('table-toggle').addEventListener('click', () => {
      const open = $('table-toggle').getAttribute('aria-expanded') !== 'true';
      $('table-toggle').setAttribute('aria-expanded', String(open));
      $('table-toggle').textContent = open ? 'Hide table' : 'Show table';
      $('chart-table').hidden = !open;
    });
    let resizeTimer = 0, lastW = window.innerWidth;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!$('debrief').hidden && window.innerWidth !== lastW) { lastW = window.innerWidth; drawChart(); }
      }, 200);
    });
  }

  async function init() {
    wire();
    try {
      const res = await fetch('story.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(res.status);
      story = await res.json();
    } catch (e) {
      $('intro-summary').textContent = 'The conversation couldn\u2019t load.';
      $('load-error').hidden = false;
      return;
    }
    buildStage();
    renderIntro();
    show('intro');
    setMood(null);
    await preloadArt();
    $('start').disabled = false;
  }

  init();
})();
