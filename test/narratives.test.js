import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build, spot } from '../scripts/narratives.js';

const s = (m, h, o, i, w = []) => ({ m, h, o, u: `https://x.test/${i}`, x: h, w });
const config = { summaries_as_of: 'x', narratives: [{ k: 'D', n: 'Delimitation', match: 'delimitation', not: 'ward delimitation' }] };

test('stories join a narrative by headline, and exclusions are respected', () => {
  const d = build([s(5, 'Delimitation panel meets', 'A', 1), s(9, 'Assam ward delimitation notice', 'B', 2), s(20, 'Rail news', 'C', 3)], config, 0);
  assert.equal(d.st.D.length, 1); assert.equal(d.tot.length, 3); assert.equal(d.list[0].match, undefined);
});

test('a sudden phrase across outlets is spotted, a person is not', () => {
  const old = Array.from({ length: 200 }, (_, i) => s(2000 + i, 'Ordinary headline here', 'A', 'o' + i));
  const now = ['A', 'B', 'C', 'D', 'E'].flatMap((o, i) => [s(10 + i, `Gurez Avalanche toll rises`, o, 'g' + i), s(30 + i, `Ravi Kumar speaks at rally`, o, 'r' + i, ['Ravi Kumar'])]);
  assert.deepEqual(spot([...now, ...old], new Set()).map((x) => x.n), ['Gurez Avalanche']);
});

test('every pattern in the config is a valid expression', () => {
  for (const n of JSON.parse(fs.readFileSync('config/narratives.json', 'utf8')).narratives) { new RegExp(n.match); if (n.not) new RegExp(n.not); assert.ok(n.n && n.p && n.q && n.f.length === 3); }
});
