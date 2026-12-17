#!/usr/bin/env node
/*
  Story check
  -----------
  Reads story.json and makes sure a designer's edits haven't broken it:
    - every scene, mood, style and ending it mentions exists
    - every scene can be reached from the start
    - every path through the conversation reaches an ending
  Then it plays every possible path and prints how they end, so you can see
  the balance of the three endings after changing numbers.

  Usage: node scripts/story-check.cjs [path/to/story.json]
*/
const fs = require('fs');
const path = require('path');

const file = path.resolve(process.argv[2] || path.join(__dirname, '..', 'story.json'));
let story;
try { story = JSON.parse(fs.readFileSync(file, 'utf8')); }
catch (e) { console.log(`FAIL story.json isn't valid JSON: ${e.message}`); process.exit(1); }

const problems = [];
const fail = m => problems.push(m);
const meters = Object.keys(story.meters || {});
const scenes = story.scenes || {};
const moods = Object.keys((story.art && story.art.moods) || {});
const endings = Object.keys(story.endings || {});

// Same rules as app.js
function test(cond, state) {
  if (!cond) return true;
  return Object.entries(cond).every(([key, value]) => {
    const m = key.match(/^(.*)(Below|AtLeast)$/);
    if (!m || !(m[1] in state)) { fail(`unknown condition "${key}"`); return false; }
    return m[2] === 'Below' ? state[m[1]] < value : state[m[1]] >= value;
  });
}
function resolveNext(next, state) {
  if (typeof next === 'string') return next;
  if (Array.isArray(next)) { for (const r of next) if (test(r.if, state)) return r.goto; }
  return null;
}
function pickEnding(state) {
  for (const r of story.endingRules || []) if (test(r.if, state)) return r.ending;
  return null;
}
const clamp = v => Math.max(0, Math.min(100, v));

// Static checks
if (!scenes[story.start]) fail(`start scene "${story.start}" doesn't exist`);
for (const [id, s] of Object.entries(scenes)) {
  if (!moods.includes(s.mood)) fail(`${id}: mood "${s.mood}" isn't in art.moods`);
  if (!s.line) fail(`${id}: has no line`);
  if (!Array.isArray(s.choices) || s.choices.length !== 3) fail(`${id}: needs exactly 3 choices`);
  const styles = (s.choices || []).map(c => c.style).sort().join(',');
  if (styles !== 'blunt,clear,vague') fail(`${id}: choices should be one vague, one blunt, one clear (found ${styles})`);
  (s.choices || []).forEach((c, i) => {
    const where = `${id} choice ${i + 1}`;
    if (!c.text) fail(`${where}: no text`);
    if (!c.coach) fail(`${where}: no coaching note`);
    if (!c.reaction || !moods.includes(c.reaction.mood)) fail(`${where}: reaction mood missing or unknown`);
    meters.forEach(m => { if (typeof c[m] !== 'number') fail(`${where}: "${m}" should be a number`); });
    const targets = typeof c.next === 'string' ? [c.next] : (c.next || []).map(r => r.goto);
    if (!targets.length) fail(`${where}: no next`);
    targets.forEach(t => {
      if (t === 'END' || (t && t.startsWith('ending:') && endings.includes(t.slice(7)))) return;
      if (!scenes[t]) fail(`${where}: next "${t}" doesn't exist`);
    });
  });
}
for (const [id, e] of Object.entries(story.endings || {})) {
  if (!moods.includes(e.mood)) fail(`ending ${id}: mood "${e.mood}" isn't in art.moods`);
}
(story.endingRules || []).forEach(r => { if (!endings.includes(r.ending)) fail(`ending rule points at unknown ending "${r.ending}"`); });

// Play every path
const counts = Object.fromEntries(endings.map(e => [e, 0]));
const lengths = {};
const seen = new Set();
const examples = {};
let total = 0;
const allPaths = [];
function walk(id, state, depth, trail) {
  if (depth > 30) { fail(`a path loops: ${trail.join(' > ')}`); return; }
  seen.add(id);
  const s = scenes[id];
  s.choices.forEach(c => {
    const next = {};
    meters.forEach(m => { next[m] = clamp(state[m] + c[m]); });
    const t = trail.concat(`${id}:${c.style}`);
    let ending = null;
    if (story.earlyEnding && test(story.earlyEnding.if, next)) ending = story.earlyEnding.ending;
    let to = ending ? null : resolveNext(c.next, next);
    if (to === 'END') ending = pickEnding(next);
    else if (to && to.startsWith('ending:')) ending = to.slice(7);
    if (ending) {
      total++; counts[ending] = (counts[ending] || 0) + 1;
      allPaths.push({ trail: t, state: next, ending });
      lengths[t.length] = (lengths[t.length] || 0) + 1;
      if (!examples[ending]) examples[ending] = { trail: t, state: next };
      return;
    }
    if (!to || !scenes[to]) { fail(`dead end after ${t.join(' > ')}`); return; }
    walk(to, next, depth + 1, t);
  });
}
if (scenes[story.start]) {
  const start = {}; meters.forEach(m => { start[m] = story.meters[m].start; });
  walk(story.start, start, 0, []);
}
Object.keys(scenes).forEach(id => { if (!seen.has(id)) fail(`scene "${id}" can't be reached`); });

// Reply lengths: the clear reply mustn't give itself away by being the longest.
const lenByStyle = { vague: [], blunt: [], clear: [] };
let clearLongest = 0;
for (const [id, sc] of Object.entries(scenes)) {
  const L = {}; (sc.choices || []).forEach(c => { L[c.style] = (c.text || '').length; lenByStyle[c.style] && lenByStyle[c.style].push(L[c.style]); });
  const others = Object.entries(L).filter(([k]) => k !== 'clear').map(([, v]) => v);
  const maxOther = Math.max(...others);
  if (L.clear > maxOther) clearLongest++;
  if (L.clear > maxOther * 1.2) fail(`${id}: the clear reply is the longest by a wide margin (${L.clear} characters against ${maxOther}). Trim it or lengthen another reply.`);
}
const sceneCount = Object.keys(scenes).length;
// No style should be reliably the longest or the shortest, or learners can pick by length.
const longest = {}, shortest = {};
for (const sc of Object.values(scenes)) {
  const r = (sc.choices || []).slice().sort((a, b) => (b.text || '').length - (a.text || '').length);
  if (!r.length) continue;
  longest[r[0].style] = (longest[r[0].style] || 0) + 1;
  shortest[r[r.length - 1].style] = (shortest[r[r.length - 1].style] || 0) + 1;
}
for (const [st, n] of Object.entries(longest)) if (n > sceneCount * 0.6) fail(`the ${st} reply is the longest in ${n} of ${sceneCount} scenes, so length gives it away.`);
for (const [st, n] of Object.entries(shortest)) if (n > sceneCount * 0.6) fail(`the ${st} reply is the shortest in ${n} of ${sceneCount} scenes, so length gives it away.`);
if (clearLongest > sceneCount / 2) fail(`the clear reply is the longest in ${clearLongest} of ${sceneCount} scenes. Keep it to half or fewer.`);
const avg = a => Math.round(a.reduce((x, y) => x + y, 0) / (a.length || 1));

console.log(`${Object.keys(scenes).length} scenes, ${total} possible paths`);
endings.forEach(e => console.log(`  ${e.padEnd(10)} ${String(counts[e]).padStart(5)} paths  (${(100 * counts[e] / total).toFixed(1)}%)`));
console.log('  decisions per path: ' + Object.entries(lengths).map(([k, v]) => `${k}: ${v}`).join(', '));
endings.forEach(e => { if (!counts[e]) fail(`no path reaches the "${e}" ending`); });
console.log(`\nReply lengths: clear is the longest in ${clearLongest} of ${sceneCount} scenes. Longest: ${Object.entries(longest).map(([k, v]) => `${k} ${v}`).join(', ')}. Shortest: ${Object.entries(shortest).map(([k, v]) => `${k} ${v}`).join(', ')}. Average characters: vague ${avg(lenByStyle.vague)}, blunt ${avg(lenByStyle.blunt)}, clear ${avg(lenByStyle.clear)}.`);

// Meter balance: a perfect run shouldn't max out, and one mistake should still show.
const fmt = st => meters.map(m => `${story.meters[m].label} ${st[m]}`).join(', ');
const styleCount = (p, st) => p.trail.filter(x => x.endsWith(':' + st)).length;
const allClear = allPaths.find(p => p.trail.every(x => x.endsWith(':clear')));
if (allClear) {
  console.log(`Meter balance:\n  every reply clear: ${fmt(allClear.state)} (${allClear.ending})`);
  meters.forEach(m => { if (allClear.state[m] >= 100) fail(`an all-clear run maxes out ${m}. Lower the gains so a top score stays rare.`); });
  ['blunt', 'vague'].forEach(st => {
    const one = allPaths.filter(p => styleCount(p, st) === 1 && styleCount(p, 'clear') === p.trail.length - 1);
    if (!one.length) return;
    const best = one.reduce((a, b) => (a.state[meters[0]] + a.state[meters[1]] >= b.state[meters[0]] + b.state[meters[1]] ? a : b));
    const worst = one.reduce((a, b) => (a.state[meters[0]] + a.state[meters[1]] <= b.state[meters[0]] + b.state[meters[1]] ? a : b));
    const ends = [...new Set(one.map(p => p.ending))].join(', ');
    console.log(`  one ${st} reply, rest clear: best ${fmt(best.state)}, worst ${fmt(worst.state)} (endings: ${ends})`);
    const gap = meters.reduce((g, m) => g + allClear.state[m] - best.state[m], 0);
    if (gap < 8) fail(`one ${st} reply can finish within ${gap} points of a perfect run. A mistake should still show at the end.`);
  });
  const top = allPaths.filter(p => meters.every(m => p.state[m] >= 90)).length;
  console.log(`  paths ending with every meter at 90 or more: ${top} of ${total}`);
  const byClear = {};
  allPaths.forEach(p => { const k = styleCount(p, 'clear'); byClear[k] = byClear[k] || {}; byClear[k][p.ending] = (byClear[k][p.ending] || 0) + 1; });
  console.log('  share of paths reaching each ending, by number of clear replies:');
  Object.keys(byClear).sort((a, b) => a - b).forEach(k => {
    const row = byClear[k], n = Object.values(row).reduce((x, y) => x + y, 0);
    console.log(`    ${String(k).padStart(2)} clear: ` + endings.map(e => `${e} ${Math.round(100 * (row[e] || 0) / n)}%`).join(', '));
  });
}
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  [...new Set(problems)].forEach(p => console.log('  FAIL ' + p));
  process.exit(1);
}
console.log('\nStory OK.');
