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

console.log(`${Object.keys(scenes).length} scenes, ${total} possible paths`);
endings.forEach(e => console.log(`  ${e.padEnd(10)} ${String(counts[e]).padStart(5)} paths  (${(100 * counts[e] / total).toFixed(1)}%)`));
console.log('  decisions per path: ' + Object.entries(lengths).map(([k, v]) => `${k}: ${v}`).join(', '));
endings.forEach(e => { if (!counts[e]) fail(`no path reaches the "${e}" ending`); });
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  [...new Set(problems)].forEach(p => console.log('  FAIL ' + p));
  process.exit(1);
}
console.log('\nStory OK.');
