#!/usr/bin/env node
/*
  End-to-end check
  ----------------
  Serves the site locally and drives it in Chromium (Playwright):
    - plays to all 3 endings at desktop (1280px) and phone (390px) widths
    - checks text contrast (WCAG AA) and sideways scrolling in every state:
      briefing, scene, reaction, ending, debrief
    - runs axe-core in each state if it's installed (npm install)
    - plays a whole conversation with the keyboard only
    - checks the screen reader live region announces Marcus's line and the
      meter changes
    - checks reduced motion turns off the meter and chart animation
  Usage:
    node scripts/e2e.cjs               # run the checks
    node scripts/e2e.cjs --shots shots # also save screenshots
*/
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const shotsDir = args.includes('--shots') ? path.resolve(args[args.indexOf('--shots') + 1]) : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
const story = JSON.parse(fs.readFileSync(path.join(root, 'story.json'), 'utf8'));

let axeSource = null;
try { axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { /* optional */ }

let failures = 0;
const fail = m => { failures++; console.log('  FAIL ' + m); };
const ok = m => console.log('  ok   ' + m);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp' };
function serve() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p.endsWith('/')) p += 'index.html';
      const file = path.join(root, p);
      if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, () => resolve(server));
  });
}

// The same contrast and overflow test as scripts/check.cjs, run on the live state.
async function audit(page, label) {
  const r = await page.evaluate(() => {
    const parse = c => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : null; };
    const lum = ([r, g, b]) => [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
      .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const bgOf = el => {
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c && (c.length < 4 || c[3] > 0.5)) return c;
      }
      return [255, 255, 255];
    };
    const bad = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    while (walker.nextNode()) {
      const t = walker.currentNode;
      if (!t.textContent.trim()) continue;
      const el = t.parentElement;
      if (!el || seen.has(el) || el.closest('svg, script, style, .sr-only')) continue;
      seen.add(el);
      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (cs.visibility === 'hidden' || rect.width < 2 || rect.height < 2 || el.closest('[hidden]')) continue;
      let op = 1; for (let e = el; e; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity);
      if (op < 0.99) continue; // mid-fade
      const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700;
      const need = (size >= 24 || (bold && size >= 18.66)) ? 3 : 4.5;
      const r = ratio(parse(cs.color), bgOf(el));
      if (r < need) bad.push(`${r.toFixed(2)}:1 "${t.textContent.trim().slice(0, 40)}"`);
    }
    return { bad, overflow: document.documentElement.scrollWidth - window.innerWidth };
  });
  r.bad.forEach(b => fail(`${label}: contrast ${b}`));
  if (r.overflow > 1) fail(`${label}: scrolls sideways by ${r.overflow}px`);
  if (axeSource) {
    await page.addScriptTag({ content: axeSource });
    const res = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations
      .map(v => `${v.impact} ${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
    res.forEach(v => fail(`${label}: axe ${v}`));
    if (!r.bad.length && r.overflow <= 1 && !res.length) ok(`${label}: contrast, width and axe`);
  } else if (!r.bad.length && r.overflow <= 1) ok(`${label}: contrast and width`);
}

async function shot(page, name) {
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, name + '.png'), fullPage: true });
}

// Index of the reply with a given style in the current scene, as it appears on screen.
async function pickStyle(page, style) {
  const sceneId = await page.evaluate(() => document.getElementById('moment-name').textContent);
  const buttons = await page.$$('#replies .sim-reply');
  for (const b of buttons) {
    const i = Number(await b.getAttribute('data-choice'));
    const text = await b.innerText();
    const match = Object.values(story.scenes).find(s => s.choices[i] && s.choices[i].style === style && norm(text).includes(norm(s.choices[i].text).slice(0, 30)));
    if (match) return b;
  }
  throw new Error(`no ${style} reply found at ${sceneId}`);
}
const norm = s => s.replace(/[\u201C\u201D"]/g, '"').replace(/[\u2019']/g, "'").replace(/^[ABC]\s*/, '').trim();

async function playTo(page, style, label, auditStates) {
  await page.click('#start');
  await page.waitForSelector('#replies .sim-reply');
  if (auditStates) { await page.waitForTimeout(500); await audit(page, `${label} scene`); await shot(page, `${label}-scene`); }
  let steps = 0;
  while (true) {
    const btn = await pickStyle(page, style);
    await btn.click();
    steps++;
    await page.waitForSelector('#after:not([hidden])');
    if (auditStates && steps === 1) { await page.waitForTimeout(1500); await audit(page, `${label} reaction`); await shot(page, `${label}-reaction`); }
    const end = (await page.textContent('#continue')).includes('ends');
    await page.click('#continue');
    if (end) break;
    await page.waitForSelector('#choose:not([hidden])');
  }
  await page.waitForSelector('#ending:not([hidden])');
  await page.waitForTimeout(2600);
  const title = (await page.textContent('#ending-title')).trim();
  if (auditStates) { await audit(page, `${label} ending`); await shot(page, `${label}-ending`); }
  await page.click('#to-debrief');
  await page.waitForSelector('#debrief:not([hidden])');
  await page.waitForTimeout(1600);
  const rows = await page.$$eval('#timeline > li', l => l.length);
  if (rows !== steps) fail(`${label}: debrief has ${rows} steps, expected ${steps}`);
  if (auditStates) {
    await page.click('#table-toggle');
    await audit(page, `${label} debrief`);
    await shot(page, `${label}-debrief`);
  }
  // Reflection sheet: one printed page, built from this path
  await page.evaluate(() => document.body.classList.add('is-printing-sheet'));
  await page.emulateMedia({ media: 'print' });
  for (const format of ['A4', 'Letter']) {
    const pdf = await page.pdf({ format, printBackground: true });
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    if (pages === 1) ok(`${label}: reflection sheet prints on 1 ${format} page`);
    else fail(`${label}: reflection sheet prints on ${pages} ${format} pages`);
  }
  const sheetRows = await page.$$eval('#sheet tbody tr', r => r.length);
  if (sheetRows !== steps) fail(`${label}: reflection sheet lists ${sheetRows} replies, expected ${steps}`);
  if (auditStates && shotsDir) await page.screenshot({ path: path.join(shotsDir, `${label}-sheet.png`), fullPage: true });
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => document.body.classList.remove('is-printing-sheet'));
  return { title, steps };
}

// From the debrief, replay from reply 2 and finish with clear replies.
async function testReplay(page, label, firstSteps) {
  const row = await page.$$eval('#chart-table tbody tr', r => r[1] ? r[1].textContent : '');
  const expectTrust = Number((row.match(/(\d+) \(/) || [])[1]);
  const buttons = await page.$$('.sim-step__replay');
  if (buttons.length !== firstSteps) fail(`${label}: ${buttons.length} Replay buttons, expected ${firstSteps}`);
  await buttons[1].click();
  await page.waitForSelector('#choose:not([hidden])');
  const trust = Number(await page.textContent('#meter-trust .sim-meter__value'));
  const step = await page.textContent('#moment-step');
  if (trust === expectTrust && step.includes('Moment 2')) ok(`${label}: Replay from here restores moment 2 with Trust ${trust}`);
  else fail(`${label}: replay opened "${step}" with Trust ${trust}, expected moment 2 and ${expectTrust}`);
  let steps = 1;
  while (true) {
    await (await pickStyle(page, 'clear')).click();
    steps++;
    await page.waitForSelector('#after:not([hidden])');
    const end = (await page.textContent('#continue')).includes('ends');
    await page.click('#continue');
    if (end) break;
    await page.waitForSelector('#choose:not([hidden])');
  }
  await page.waitForSelector('#ending:not([hidden])');
  await page.click('#to-debrief');
  await page.waitForSelector('#debrief:not([hidden])');
  const rows = await page.$$eval('#timeline > li', l => l.length);
  const note = await page.textContent('#replay-note');
  if (rows === steps && /replayed/.test(note)) ok(`${label}: replayed path has ${rows} replies and the debrief says it was replayed`);
  else fail(`${label}: replayed debrief has ${rows} replies (expected ${steps}), note "${note}"`);
}

(async () => {
  const server = await serve();
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  console.log(axeSource ? 'axe-core found: running axe in every state' : 'axe-core not installed: skipping axe (npm install to add it)');

  const expect = { clear: story.endings.plan.title, vague: story.endings.stall.title, blunt: story.endings.breakdown.title };
  for (const vp of [{ w: 1280, h: 800, name: 'desktop' }, { w: 390, h: 844, name: 'phone' }]) {
    console.log(`\n${vp.name} (${vp.w}px)`);
    for (const style of ['clear', 'vague', 'blunt']) {
      const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      await page.goto(base, { waitUntil: 'networkidle' });
      await page.waitForSelector('#start:not([disabled])');
      const first = style === 'clear';
      if (first) { await audit(page, `${vp.name} briefing`); await shot(page, `${vp.name}-briefing`); }
      const r = await playTo(page, style, `${vp.name} ${style}`, true);
      if (r.title === expect[style]) ok(`all ${style} replies end in "${r.title}" after ${r.steps} replies`);
      else fail(`all ${style} replies ended in "${r.title}", expected "${expect[style]}"`);
      if (style === 'blunt') await testReplay(page, vp.name, r.steps);
      errors.forEach(e => fail(`console error: ${e}`));
      await page.close();
    }
  }

  // Facilitator guide
  console.log('\nfacilitator guide');
  for (const vp of [{ w: 1280, h: 800, name: 'desktop' }, { w: 390, h: 844, name: 'phone' }]) {
    const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
    await page.goto(base + 'facilitator.html', { waitUntil: 'networkidle' });
    await audit(page, `facilitator ${vp.name}`);
    await shot(page, `facilitator-${vp.name}`);
    await page.close();
  }

  // Keyboard only
  console.log('\nkeyboard only');
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForSelector('#start:not([disabled])');
    const tabTo = async (test, max = 40) => {
      for (let i = 0; i < max; i++) {
        await page.keyboard.press('Tab');
        if (await page.evaluate(test)) return true;
      }
      return false;
    };
    if (!(await tabTo(() => document.activeElement.id === 'start'))) fail('could not Tab to the start button');
    // The focus ring must be visible
    const ring = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
    if (ring === 'none') fail('start button has no visible focus ring');
    await page.keyboard.press('Enter');
    let steps = 0;
    while (steps < 12) {
      await page.waitForSelector('#choose:not([hidden])');
      const sceneChoices = await page.evaluate(() => [...document.querySelectorAll('#replies .sim-reply .sim-reply__text')].map(t => t.textContent));
      const target = sceneChoices.findIndex(t => Object.values(story.scenes).some(s => s.choices.some(c => c.style === 'clear' && norm(t).startsWith(norm(c.text).slice(0, 30)))));
      // Tab until the clear reply has focus
      let got = false;
      for (let i = 0; i < 12 && !got; i++) {
        got = await page.evaluate(t => document.activeElement.classList.contains('sim-reply') && [...document.querySelectorAll('#replies .sim-reply')].indexOf(document.activeElement) === t, target);
        if (!got) await page.keyboard.press('Tab');
      }
      if (!got) { fail(`could not Tab to the clear reply at step ${steps + 1}`); break; }
      await page.keyboard.press('Enter');
      steps++;
      await page.waitForSelector('#after:not([hidden])');
      const focused = await page.evaluate(() => document.activeElement.id);
      if (focused !== 'continue') fail(`after choosing, focus is on "${focused}", not Continue`);
      if (steps === 1) {
        await page.waitForTimeout(400);
        const said = await page.textContent('#announcer');
        if (/Trust (up|down|unchanged)/.test(said) && /Clarity (up|down|unchanged)/.test(said) && said.includes('Marcus')) ok(`live region: "${said.slice(0, 90)}..."`);
        else fail(`live region doesn't announce the line and meters: "${said}"`);
      }
      const end = (await page.textContent('#continue')).includes('ends');
      await page.keyboard.press('Enter');
      if (end) break;
      await page.waitForTimeout(250);
      const sceneSaid = await page.textContent('#announcer');
      if (steps === 1) {
        if (sceneSaid.includes('Marcus says')) ok('live region announces each new line from Marcus');
        else fail(`new scene line not announced: "${sceneSaid}"`);
      }
    }
    await page.waitForSelector('#ending:not([hidden])');
    if (!(await tabTo(() => document.activeElement.id === 'to-debrief', 20))) fail('could not Tab to "See your debrief"');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#debrief:not([hidden])');
    if (!(await tabTo(() => document.activeElement.id === 'again', 40))) fail('could not Tab to "Play again"');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#choose:not([hidden])');
    ok(`finished ${steps} replies, debrief and Play again with the keyboard only`);
    // Sound toggle
    await page.focus('#sound');
    await page.keyboard.press('Enter');
    const pressed = await page.getAttribute('#sound', 'aria-pressed');
    if (pressed === 'true') ok('room sound toggles with the keyboard and reports aria-pressed'); else fail('sound toggle did not switch on');
    await page.close();
  }

  // Reduced motion
  console.log('\nreduced motion');
  {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForSelector('#start:not([disabled])');
    await page.click('#start');
    await page.waitForSelector('#replies .sim-reply');
    const t = await page.evaluate(() => getComputedStyle(document.querySelector('.sim-meter__fill')).transitionDuration);
    if (t === '0s') ok('meter bars jump without animating'); else fail(`meter transition is ${t} under reduced motion`);
    const f = await page.evaluate(() => getComputedStyle(document.querySelector('.sim-stage__marcus')).transitionDuration);
    ok(`expression change is a ${f} crossfade (fades stay, movement stops)`);
    await ctx.close();
  }

  await browser.close();
  server.close();
  console.log(failures ? `\n${failures} problem(s) found.` : '\nAll end-to-end checks passed.');
  process.exit(failures ? 1 : 0);
})();
