#!/usr/bin/env node
// Live check: plays the same path on the published site and on a local copy,
// prints the reflection sheet from both, and confirms they match.
//
//   node scripts/live-check.cjs                       # https://jettonmeador.github.io/feedback-sim/
//   node scripts/live-check.cjs https://example.org/  # any other address
//   node scripts/live-check.cjs --out shots/live      # also save the live PDF and screenshots
//
// Needs Playwright. Exits 1 if anything differs.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const outDir = outAt >= 0 ? path.resolve(args[outAt + 1]) : null;
const liveUrl = args.find((a, i) => /^https?:/.test(a) && !(outAt >= 0 && i === outAt + 1)) || 'https://jettonmeador.github.io/feedback-sim/';
const story = JSON.parse(fs.readFileSync(path.join(root, 'story.json'), 'utf8'));

// One realistic path: mostly clear, with a vague reply at moment 3 and a blunt one at moment 6.
const PATH = ['clear', 'clear', 'vague', 'clear', 'clear', 'blunt', 'clear', 'clear', 'clear', 'clear'];

let failed = 0;
const ok = m => console.log('  ok   ' + m);
const fail = m => { failed++; console.log('  FAIL ' + m); };

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function serve() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p.endsWith('/')) p += 'index.html';
      const file = path.join(root, p);
      if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, () => resolve(server));
  });
}

const norm = s => s.replace(/[\u201C\u201D"]/g, '"').replace(/[\u2019']/g, "'").replace(/^[ABC]\s*/, '').trim();
async function pick(page, style) {
  for (const b of await page.$$('#replies .sim-reply')) {
    const i = Number(await b.getAttribute('data-choice'));
    const text = norm(await b.innerText());
    if (Object.values(story.scenes).some(s => s.choices[i] && s.choices[i].style === style && text.includes(norm(s.choices[i].text).slice(0, 30)))) return b;
  }
  throw new Error(`no ${style} reply on screen`);
}

async function play(browser, url, label) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const res = await page.goto(url, { waitUntil: 'networkidle' });
  if (!res || !res.ok()) throw new Error(`${label}: ${url} answered ${res && res.status()}`);
  const served = await page.evaluate(() => fetch('story.json', { cache: 'no-store' }).then(r => r.text()));
  await page.click('#start');
  await page.waitForSelector('#replies .sim-reply');
  const said = [];
  for (let step = 0; ; step++) {
    const b = await pick(page, PATH[step]);
    said.push(norm(await b.innerText()));
    await b.click();
    await page.waitForSelector('#after:not([hidden])');
    const end = (await page.textContent('#continue')).includes('ends');
    await page.click('#continue');
    if (end) break;
    await page.waitForSelector('#choose:not([hidden])');
  }
  await page.waitForSelector('#ending:not([hidden])');
  await page.waitForTimeout(2600);
  const ending = (await page.textContent('#ending-title')).trim();
  const meters = await page.$$eval('#meters .sim-meter__track', ts => ts.map(t => `${document.getElementById(t.getAttribute('aria-labelledby')).textContent} ${t.getAttribute('aria-valuenow')}`).join(', '));
  if (outDir) await page.screenshot({ path: path.join(outDir, `${label}-ending.png`) });
  await page.click('#to-debrief');
  await page.waitForSelector('#debrief:not([hidden])');
  await page.waitForTimeout(1600);
  if (outDir) await page.screenshot({ path: path.join(outDir, `${label}-debrief.png`), fullPage: true });

  // Print the reflection sheet the way the Print button does.
  await page.evaluate(() => document.body.classList.add('is-printing-sheet'));
  await page.emulateMedia({ media: 'print' });
  const pages = {};
  for (const format of ['A4', 'Letter']) {
    const pdf = await page.pdf({ format, printBackground: true });
    pages[format] = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    if (outDir && format === 'Letter') fs.writeFileSync(path.join(outDir, `${label}-sheet.pdf`), pdf);
  }
  const sheet = await page.$$eval('#sheet tbody tr', rows => rows.map(r => r.innerText.replace(/\s+/g, ' ').trim()));
  await page.close();
  return { served, said, ending, meters, pages, sheet };
}

(async () => {
  if (outDir) fs.mkdirSync(outDir, { recursive: true });
  const server = await serve();
  const localUrl = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  try {
    console.log(`Live: ${liveUrl}`);
    const live = await play(browser, liveUrl, 'live');
    const local = await play(browser, localUrl, 'local');

    if (live.served === fs.readFileSync(path.join(root, 'story.json'), 'utf8')) ok('live story.json is the same as this checkout');
    else fail('live story.json differs from this checkout (Pages may still be building)');

    ok(`live run: ${live.said.length} replies, ending "${live.ending}", ${live.meters}`);
    if (JSON.stringify(live.said) === JSON.stringify(local.said)) ok('same replies on screen as the local run');
    else fail('the replies on screen differ from the local run');
    if (live.ending === local.ending) ok(`same ending as the local run`); else fail(`ending "${live.ending}" live, "${local.ending}" locally`);
    if (live.meters === local.meters) ok('same final meters as the local run'); else fail(`meters "${live.meters}" live, "${local.meters}" locally`);

    for (const f of ['A4', 'Letter']) {
      if (live.pages[f] === 1) ok(`live reflection sheet prints on 1 ${f} page`);
      else fail(`live reflection sheet prints on ${live.pages[f]} ${f} pages`);
    }
    if (live.sheet.length === live.said.length) ok(`live sheet lists all ${live.sheet.length} replies`);
    else fail(`live sheet lists ${live.sheet.length} replies, expected ${live.said.length}`);
    if (JSON.stringify(live.sheet) === JSON.stringify(local.sheet)) ok('live sheet matches the local sheet row for row');
    else fail('live sheet differs from the local sheet');
  } catch (e) {
    fail(e.message);
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failed ? `\n${failed} live check(s) failed.` : '\nLive site matches what we tested.');
  process.exit(failed ? 1 : 0);
})();
