import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bigStories, build, loadStories, sideKey, STATES } from '../scripts/narratives.js';

const s = (m, h, os, st = [], g) => ({ m, h, os: [].concat(os), u: `https://x.test/${encodeURIComponent(h)}${m}`, st, l: 'en', ...(g ? { g } : {}) });
const config = { summaries_as_of: 'x', narratives: [{ k: 'D', n: 'Delimitation', match: 'delimitation', not: 'ward delimitation' }] };

test('stories join a narrative by headline, and exclusions are respected', () => {
  const d = build([s(5, 'Delimitation panel meets', ['A', 'B', 'C']), s(9, 'Assam ward delimitation notice', 'B'), s(70, 'Rail news', 'C')], config, 0);
  assert.equal(d.st.D.length, 1); assert.equal(d.st.D[0][5].length, 3); assert.equal(d.list[0].match, undefined);
  assert.deepEqual(d.hours.all, [4, 1]);
});

test('a big story that no narrative covers is always listed', () => {
  const all = [s(5, 'Chandigarh mayor election counting begins', ['A', 'B']), s(50, 'Counting begins for Chandigarh mayor', ['C', 'D']), s(60, 'Small item here', 'E'), s(61, 'Delimitation panel meets', ['A', 'B', 'C', 'D'])];
  const d = build(all, config, 0), big = d.list.filter((n) => n.big);
  assert.equal(big.length, 1); assert.equal(d.st[big[0].k].length, 2);
  assert.equal(bigStories(all, new Set(all)).length, 0);
});

test('district stories are grouped by subject and carry their State', () => {
  const up = STATES.indexOf('Uttar Pradesh'), d = build([], config, 0, [s(5, 'Farmers block road over delimitation', 'Amar Ujala Agra', [up], ['Farmers and Land'])]);
  const loc = d.list.find((n) => n.loc); assert.equal(loc.n, 'Farmers and land'); assert.deepEqual(d.st[loc.k][0][4], [up]); assert.equal(d.st.D[0][6], 1); assert.equal(d.local.by[up][0], 1);
});

test('day files are read with outlets and States; district files keep every story', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nv-')); fs.mkdirSync(path.join(dir, 'media')); const now = Date.parse('2027-01-02T06:00:00Z'), d = '2027-01-02T05:00:00Z';
  fs.writeFileSync(path.join(dir, 'media', '2027-01-02.json'), JSON.stringify({ stories: [{ k: 'a', d, h: 'X', u: 'https://x.test/1', o: ['toi-india', 'ht-india'], st: ['New Delhi', 'Nowhere'] }] }));
  fs.writeFileSync(path.join(dir, 'media', 'local-2027-01-02.json'), JSON.stringify({ stories: [1, 2].map((i) => ({ k: 'protest', d, h: `L${i}`, u: `https://x.test/l${i}`, o: 'Local', st: ['Goa'], g: [] })) }));
  const m = loadStories(dir, now); assert.equal(m.length, 1); assert.equal(m[0].os.length, 2); assert.deepEqual(m[0].st, [STATES.indexOf('Delhi')]); assert.equal(loadStories(dir, now, true).length, 2);
});

test('every pattern in the config is a valid expression', () => {
  for (const n of JSON.parse(fs.readFileSync('config/narratives.json', 'utf8')).narratives) { new RegExp(n.match); if (n.not) new RegExp(n.not); assert.ok(n.n && n.p && n.q && n.f.length === 3); }
});

test('sides come from the AI desk, near copies follow them, and district stories are left out', () => {
  const a = s(5, 'Delimitation panel chairman resigns after Congress protest Delhi', 'A'), copy = s(4, 'Delimitation panel chairman resigns after huge Congress protest Delhi', 'B'), other = s(3, 'Delimitation letter reaches speakers', 'C');
  const d = build([a, copy, other], config, 0, [s(6, 'Delimitation rally village', 'Local', [], ['x'])], {}, new Set(), { D: { who: ['G', 'C'], t: ['Panel'], at: '', s: { [sideKey(a.u, a.h)]: 'B0:Who said what.' } } });
  assert.deepEqual(d.sd.D.r, [[1, 'B', 0], [2, 'B', 0, 'Who said what.']]); assert.equal(d.ol[0], 'en');
});
